import {createClient} from 'jsr:@supabase/supabase-js@2';
import {driveId,driveStorage} from '../_shared/galeria-drive.ts';
import {driveCredentialBox,offlineDriveOAuth} from '../_shared/galeria-drive-oauth.ts';
import {confirmDriveGrant,serveDriveConnection,verifiedSessionClaim} from '../_shared/galeria-drive-conexao.ts';

const requireEnv=(k:string)=>{
  const v=Deno.env.get(k)?.trim();
  if(!v)throw new Error('O Google Drive não foi configurado.');
  return v;
};

// Staging draft. These are configuration values; none is returned to the browser.
const project=requireEnv('SUPABASE_URL');
const sb=createClient(project,requireEnv('SUPABASE_SERVICE_ROLE_KEY'),
  {auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const appOrigin=requireEnv('DRIVE_OAUTH_APP_ORIGIN');
const audience=requireEnv('DRIVE_OAUTH_AUDIENCE');
const deployment=requireEnv('DRIVE_OAUTH_DEPLOYMENT');
if(deployment!=='staging'&&deployment!=='production')throw new Error('Ambiente de autorização inválido.');
if(!['testing','in_production','internal','personal'].includes(audience)||
   ((deployment==='production'||appOrigin==='https://app.astartstudio.com.br')&&audience==='testing'))
  throw new Error('A autorização em teste não pode sustentar galerias de produção.');
const redirect=new URL(requireEnv('DRIVE_OAUTH_REDIRECT_URI'));
if(redirect.origin!==appOrigin||redirect.pathname!=='/google-drive/retorno')
  throw new Error('Retorno da Astart inválido.');
const root=driveId(requireEnv('DRIVE_OAUTH_ROOT_ID'));
const accountHint=requireEnv('DRIVE_OAUTH_ACCOUNT_EMAIL').toLowerCase();
const clientId=requireEnv('DRIVE_OAUTH_CLIENT_ID'),clientSecret=requireEnv('DRIVE_OAUTH_CLIENT_SECRET');
const box=await driveCredentialBox(requireEnv('DRIVE_OAUTH_ENCRYPTION_KEY'),new URL(project).host+':'+clientId);
const oauth=offlineDriveOAuth({clientId,clientSecret,redirectUri:redirect.href,accountHint,store:{
  async create(p) {
    const {error}=await sb.rpc('drive_oauth_iniciar',{p_sessao:p.ownerSession,
      p_estado_hash:p.stateHash,p_verificador:p.verifier});
    if(error)throw new Error('A autorização não pôde iniciar nesta sessão.');
  },
  async consume(p) {
    const {data,error}=await sb.rpc('drive_oauth_consumir',{p_sessao:p.ownerSession,p_estado_hash:p.stateHash});
    return !error&&typeof data==='string' ? data : null;
  },
}});

Deno.serve(serveDriveConnection({appOrigin,
  async activeSession(bearer) {
    const {data,error}=await sb.auth.getUser(bearer);
    if(error||!data.user)return null;
    return verifiedSessionClaim(bearer,data.user.id);
  },
  begin:oauth.begin,
  async authorizeAndSave(session,state,code) {
    await confirmDriveGrant({
      exchange:()=>oauth.finish(session,state,code),
      async refreshAndCheck(refreshToken) {
        // Intentionally ignore the just-issued access token. The refresh grant itself must work.
        const drive=driveStorage({clientId,clientSecret,refreshToken});
        const authorized=await drive.driveAccount();
        if(authorized!==accountHint)throw new Error('Use a conta do Drive da Astart.');
        await drive.requirePrivateFolder(root);
      },
      encrypt:box.seal,
      async save(encrypted) {
        const {error}=await sb.rpc('drive_oauth_salvar',{p_sessao:session,p_raiz:root,p_token_cifrado:encrypted});
        if(error)throw new Error('A autorização não pôde ser salva nesta sessão.');
      },
    });
  },
}));
