import test from 'node:test';
import assert from 'node:assert/strict';
import {serveDriveConnection,confirmDriveGrant,verifiedSessionClaim} from '../supabase/functions/_shared/galeria-drive-conexao.ts';
const origin='https://astart.example';
const sid='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const token='an.authorized.token.with.enough.bytes';
const deps=(plus={})=>({appOrigin:origin,activeSession:async()=>sid,
  begin:async(a)=>{assert.equal(a,sid);return 'https://accounts.google.com/test';},
  authorizeAndSave:async(a,b,c)=>{assert.deepEqual([a,b,c],[sid,'state','code']);},...plus});
const req=(body,{o=origin,t=token,method='POST'}={})=>new Request('https://server.example/functions/connection',{
  method,headers:{Origin:o,Authorization:'Bearer '+t,'Content-Type':'application/json'},
  ...(method==='POST'?{body:typeof body==='string'?body:JSON.stringify(body)}:{}),
});
test('allows only configured origin and a verified session',async()=>{
  let called=0;
  const app=serveDriveConnection(deps({activeSession:async()=>{called++;return null;}}));
  const foreign=await app(req({acao:'iniciar'},{o:'https://other.example'}));
  assert.equal(foreign.status,403);
  assert.equal(foreign.headers.has('Access-Control-Allow-Origin'),false);
  assert.equal(called,0);
  assert.equal((await app(req({acao:'iniciar'},{t:'short'}))).status,401);
  assert.equal((await app(req({acao:'iniciar'}))).status,401);
  const opt=await app(req(null,{method:'OPTIONS'}));
  assert.equal(opt.status,204);
  assert.equal(opt.headers.get('Access-Control-Allow-Origin'),origin);
});
test('POST returns only authorization URL or boolean; errors do not disclose tokens',async()=>{
  const app=serveDriveConnection(deps());
  assert.deepEqual(await (await app(req({acao:'iniciar'}))).json(),{url:'https://accounts.google.com/test'});
  assert.deepEqual(await (await app(req({acao:'confirmar',estado:'state',codigo:'code'}))).json(),{conectado:true});
  assert.equal((await app(req('a'.repeat(8300)))).status,413);
  assert.equal((await app(req(null))).status,400);
  const refused=await serveDriveConnection(deps({authorizeAndSave:async()=>{throw Error('very private');}}))(req({acao:'confirmar',estado:'state',codigo:'code'}));
  assert.equal(refused.status,409);
  assert.equal(refused.headers.get('Cache-Control'),'no-store');
  assert.doesNotMatch(await refused.text(),/very private/);
});
test('session identifier belongs to the identity verified against server',()=>{
  const jwt=(r)=>'x.'+Buffer.from(JSON.stringify(r)).toString('base64url')+'.y';
  const base={sub:'owner',role:'authenticated',session_id:sid};
  assert.equal(verifiedSessionClaim(jwt(base),'owner'),sid);
  assert.equal(verifiedSessionClaim(jwt(base),'other'),null);
  assert.equal(verifiedSessionClaim(jwt({...base,role:'anon'}),'owner'),null);
  assert.equal(verifiedSessionClaim(jwt({...base,session_id:'bad'}),'owner'),null);
});
test('rejects folder or account mismatch before persisting anything; only ciphertext is stored',async()=>{
  const steps=[];
  const d={exchange:async()=>({refreshToken:'rawfake'}),refreshAndCheck:async(t)=>{
    assert.equal(t,'rawfake');steps.push('check');
  },encrypt:async(t)=>{assert.equal(t,'rawfake');steps.push('encrypt');return 'cipher';},
  save:async(t)=>{assert.equal(t,'cipher');steps.push('save');}};
  await assert.rejects(confirmDriveGrant({...d,refreshAndCheck:async()=>{throw Error('wrong folder')}}),/wrong folder/);
  assert.deepEqual(steps,[]);
  await confirmDriveGrant(d);
  assert.deepEqual(steps,['check','encrypt','save']);
});
