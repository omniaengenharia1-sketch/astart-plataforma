import test from 'node:test';
import assert from 'node:assert/strict';
import { offlineDriveOAuth, driveCredentialBox, DRIVE_FILE_SCOPE } from '../supabase/functions/_shared/galeria-drive-oauth.ts';
const owner='10000000-0000-4000-8000-000000000001';
const other='10000000-0000-4000-8000-000000000002';
const code='valid-synthetic-code';
function setup(reply) {
  let time=1, calls=[];
  const states=new Map();
  const client=offlineDriveOAuth({clientId:'synthetic.apps.googleusercontent.com',clientSecret:'synthetic',
    redirectUri:'https://astart.test/oauth/retorno',now:()=>time,accountHint:'agency@example.test',
    store:{
      async create(p){states.set(p.stateHash,p)},
      async consume(k){const p=states.get(k.stateHash);if(!p||p.ownerSession!==k.ownerSession||p.expiresAt<=k.now)return null;
        states.delete(k.stateHash);return p.verifier},
    },
    async fetcher(url,init){calls.push({url,init});return new Response(JSON.stringify(reply??{
      token_type:'Bearer',expires_in:3600,scope:DRIVE_FILE_SCOPE,access_token:'synthetic-access',refresh_token:'synthetic-refresh',
    }),{status:200})},
  });
  return {client,states,calls,advance: (n)=>{time+=n}};
}
test('offline Drive grant is least-scope, fixed redirect, and has S256 with the server-only verifier',async()=>{
  const {client,states,calls}=setup();
  const u=new URL(await client.begin(owner)), p=[...states.values()][0], q=u.searchParams;
  assert.equal(u.origin,'https://accounts.google.com');
  assert.equal(q.get('scope'),DRIVE_FILE_SCOPE);
  assert.equal(q.get('access_type'),'offline');
  assert.equal(q.get('include_granted_scopes'),'false');
  assert.equal(q.get('code_challenge_method'),'S256');
  assert.notEqual(p.stateHash,q.get('state'));
  assert(!u.href.includes(p.verifier));
  assert(!q.has('client_secret'));
  assert.deepEqual(await client.finish(owner,q.get('state'),code),{accessToken:'synthetic-access',refreshToken:'synthetic-refresh'});
  assert.equal(calls[0].url,'https://oauth2.googleapis.com/token');
  assert.equal(calls[0].init.redirect,'error');
  assert.equal(calls[0].init.body.get('code_verifier'),p.verifier);
  assert.equal(calls[0].init.body.get('redirect_uri'),'https://astart.test/oauth/retorno');
});
test('authorization is session-bound, one-use even under overlap, and fails after expiry',async()=>{
  const {client,calls,advance}=setup();
  const state=new URL(await client.begin(owner)).searchParams.get('state');
  await assert.rejects(client.finish(other,state,code),/venceu/);
  assert.equal(calls.length,0);
  const race=await Promise.allSettled([client.finish(owner,state,code),client.finish(owner,state,code)]);
  assert.equal(race.filter(x=>x.status==='fulfilled').length,1);
  assert.equal(calls.length,1);
  const exp=new URL(await client.begin(owner)).searchParams.get('state');
  advance(600_000);
  await assert.rejects(client.finish(owner,exp,code),/venceu/);
});
test('scope expansion or lack of refresh token is rejected',async()=>{
  for(const bad of [{scope:DRIVE_FILE_SCOPE+' https://www.googleapis.com/auth/drive',refresh_token:'synthetic'},
                    {scope:DRIVE_FILE_SCOPE,refresh_token:''}]){
    const {client}=setup({token_type:'Bearer',expires_in:3600,access_token:'synthetic-access',...bad});
    const state=new URL(await client.begin(owner)).searchParams.get('state');
    await assert.rejects(client.finish(owner,state,code),/limitada/);
  }
});
test('stored refresh token is encrypted, tamper-checked, and bound to its integration',async()=>{
  const key=Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
  const box=await driveCredentialBox(key,'astart.test.owner');
  const e=await box.seal('synthetic-refresh');
  assert(!e.includes('synthetic-refresh'));
  assert.notEqual(await box.seal('synthetic-refresh'),e);
  assert.equal(await box.open(e),'synthetic-refresh');
  const p=e.split('.');p[2]=(p[2][0]==='a'?'b':'a')+p[2].slice(1);
  await assert.rejects(box.open(p.join('.')),/inválida/);
  await assert.rejects((await driveCredentialBox(key,'astart.other.owner')).open(e),/inválida/);
});
