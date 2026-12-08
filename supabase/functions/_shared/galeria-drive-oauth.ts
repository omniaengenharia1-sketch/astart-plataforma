/** Authorization Code + PKCE for the workspace owner's offline Drive connection.
 * Keep the verifier server-side; consume state atomically, scoped to the active owner's session.
 * The route must never log request bodies, OAuth token endpoints' responses or raw grants.
 */
export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const TOKEN = 'https://oauth2.googleapis.com/token';
const AUTHORIZE = 'https://accounts.google.com/o/oauth2/v2/auth';
const OPAQUE = /^[A-Za-z0-9_-]{43}$/;
const SESSION = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const utf8 = new TextEncoder();

const encode = (input: Uint8Array) => btoa(String.fromCharCode(...input))
  .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
function decode(input: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(input) || input.length % 4 === 1)
    throw new Error('Codificação da autorização inválida.');
  return Uint8Array.from(atob(input.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
}
const random = (length: number) => encode(crypto.getRandomValues(new Uint8Array(length)));
const digest = async (value: string) => encode(new Uint8Array(await crypto.subtle.digest('SHA-256', utf8.encode(value))));

type Pending = { stateHash: string; ownerSession: string; verifier: string; expiresAt: number };
type PendingStore = {
  create(p: Pending): Promise<void>;
  /** Atomically deletes and returns the verifier only for this session, state and time. */
  consume(key: { stateHash: string; ownerSession: string; now: number }): Promise<string | null>;
};
type Config = {
  clientId: string; clientSecret: string; redirectUri: string;
  accountHint?: string; store: PendingStore; now?: () => number; fetcher?: typeof fetch;
};

export function offlineDriveOAuth({clientId,clientSecret,redirectUri,accountHint,store,now=Date.now,fetcher=fetch}: Config) {
  const redirect = new URL(redirectUri);
  if (redirect.protocol!=='https:' || redirect.username || redirect.password || redirect.search || redirect.hash ||
      !/^[a-z0-9_-]+\.apps\.googleusercontent\.com$/i.test(clientId) || !clientSecret.trim())
    throw new Error('Configuração do Google Drive inválida.');
  const fixedRedirect=redirect.href;

  async function begin(ownerSession: string) {
    if(!SESSION.test(ownerSession)) throw new Error('Reabra sua sessão da Astart.');
    const state=random(32), verifier=random(32);
    const url=new URL(AUTHORIZE);
    url.search=new URLSearchParams({
      response_type:'code', client_id:clientId, redirect_uri:fixedRedirect, scope:DRIVE_FILE_SCOPE,
      access_type:'offline', prompt:'consent', include_granted_scopes:'false', state,
      code_challenge:await digest(verifier), code_challenge_method:'S256',
      ...(accountHint ? {login_hint:accountHint} : {}),
    }).toString();
    await store.create({stateHash:await digest(state),ownerSession,verifier,expiresAt:now()+600_000});
    return url.href;
  }

  async function finish(ownerSession:string,state:string,code:string) {
    if(!SESSION.test(ownerSession)||!OPAQUE.test(state)||typeof code!=='string'||
       !/^[\x21-\x7e]{12,4096}$/.test(code))
      throw new Error('Resposta de autorização inválida.');
    const verifier=await store.consume({stateHash:await digest(state),ownerSession,now:now()});
    if(!verifier||!OPAQUE.test(verifier)) throw new Error('A autorização venceu ou já foi usada.');
    const response=await fetcher(TOKEN,{
      method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({grant_type:'authorization_code',code,code_verifier:verifier,
        client_id:clientId,client_secret:clientSecret,redirect_uri:fixedRedirect}),
      cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12_000),
    });
    if(!response.ok) {
      await response.body?.cancel();
      throw new Error('O Google recusou a autorização. Inicie uma nova conexão.');
    }
    const result=await response.json();
    if (!result || typeof result.scope!=='string' ||
        new Set(result.scope.trim().split(/\s+/)).size!==1||result.scope.trim()!==DRIVE_FILE_SCOPE||
        typeof result.refresh_token!=='string'||!result.refresh_token||result.refresh_token.length>4096||
        typeof result.access_token!=='string'||!result.access_token||result.access_token.length>8192||
        typeof result.token_type!=='string'||result.token_type.toLowerCase()!=='bearer'||
        !Number.isSafeInteger(result.expires_in)||result.expires_in<30)
      throw new Error('O Google não devolveu uma autorização válida e limitada.');
    // Server-only return. Verify private root, and save only encrypted refresh token.
    return {accessToken:result.access_token as string,refreshToken:result.refresh_token as string};
  }
  return {begin,finish};
}

/** Key is 32 independently random bytes encoded as base64url, stored outside the database. */
export async function driveCredentialBox(encodedKey:string, binding:string) {
  if(!OPAQUE.test(encodedKey)||!/^[-\w.:]{8,220}$/.test(binding))
    throw new Error('Chave de armazenamento inválida.');
  const raw=decode(encodedKey);
  const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
  const additionalData=utf8.encode('astart:drive:v1:'+binding);
  async function seal(secret:string) {
    if(!secret||secret.length>4096||!(/^[\x21-\x7e]+$/).test(secret))
      throw new Error('Autorização do Drive inválida.');
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData},key,utf8.encode(secret));
    return 'v1.'+encode(iv)+'.'+encode(new Uint8Array(bytes));
  }
  async function open(envelope:string) {
    const m=/^v1\.([A-Za-z0-9_-]{16})\.([A-Za-z0-9_-]{23,5500})$/.exec(envelope);
    if(!m) throw new Error('Autorização armazenada inválida.');
    try{
      const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(m[1]),additionalData},key,decode(m[2]));
      return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    }catch{
      throw new Error('Autorização armazenada inválida.');
    }
  }
  return {seal,open};
}
