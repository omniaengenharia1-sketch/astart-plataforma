import test from 'node:test';
import assert from 'node:assert/strict';
import {mediaGrants,downloadHeaders} from '../supabase/functions/_shared/galeria-drive-acesso.ts';
const g={ galeria:crypto.randomUUID(),item:crypto.randomUUID(),permissao:'baixar',vinculo:'link',autorizacao:crypto.randomUUID(),exp:1600 };
const key=()=>crypto.getRandomValues(new Uint8Array(32));
test('bilhete contém somente os campos autorizados e expira',async()=>{
  const m=await mediaGrants(key());
  const ticket=await m.sign({...g,refreshToken:'not allowed'},1000);
  assert.deepEqual(await m.verify(ticket,1010),g);
  assert.equal(await m.verify(ticket,1600),null);
  await assert.rejects(m.sign({...g,permissao:'ver',exp:1901},1000),/inválidos/);
  const linkDemorado=await m.sign({...g,exp:1000+6*60*60},1000);
  assert.equal((await m.verify(linkDemorado,2000))?.permissao,'baixar');
  assert.equal(await m.verify(linkDemorado,1000+6*60*60),null);
  await assert.rejects(m.sign({...g,exp:1001+6*60*60},1000),/inválidos/);
});
test('trocar galeria, item ou permissão invalida a assinatura',async()=>{
  const m=await mediaGrants(key());
  const ticket=await m.sign(g,1000);
  const [p,s]=ticket.split('.');
  const raw=JSON.parse(Buffer.from(p,'base64url').toString());
  for(const change of [{galeria:crypto.randomUUID()},{item:crypto.randomUUID()},{permissao:'ver'}]){
    assert.equal(await m.verify(Buffer.from(JSON.stringify({...raw,...change})).toString('base64url')+'.'+s,1000),null);
  }
  assert.equal(await (await mediaGrants(key())).verify(ticket,1000),null);
});
test('malformados e tamanho excessivo são recusados',async()=>{
  const m=await mediaGrants(key());
  for(const t of ['','0','.','a.b.c','?','a'.repeat(901)])assert.equal(await m.verify(t,1000),null);
});
test('nome com acento é preservado no download sem injetar cabeçalhos',()=>{
  const h=downloadHeaders(new Headers(), 'aniversário\r\nX-Bad: valor.jpeg',true);
  assert.match(h.get('content-disposition'),/^attachment;/);
  assert.match(h.get('content-disposition'),/anivers%C3%A1rio/);
  assert.equal(h.has('X-Bad'),false);
  assert.equal(h.get('cache-control'),'private, no-store');
  assert.equal(h.get('referrer-policy'),'no-referrer');
});
