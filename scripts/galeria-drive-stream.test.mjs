import assert from 'node:assert/strict';
import test from 'node:test';
import {serveDriveOriginal} from '../supabase/functions/_shared/galeria-drive-stream.ts';
const f={arquivo_id:'drive-original',pasta_id:'private-folder',nome:'Cliente & café.jpeg',mime:'image/jpeg',bytes:5};
const g={galeria:crypto.randomUUID(), item:crypto.randomUUID(), vinculo:'link', autorizacao:crypto.randomUUID(), permissao:'baixar',exp:99999};
const deps=(patch={})=>({
 verify:async t=>t==='ticket-only'?g:null, resolve:async a=>a===g?f:null,
 read:async()=>new Response('abcde',{headers:{'Content-Length':'5','Location':'https://drive.google.com/private',
 'Set-Cookie':'secret=s','Content-Type':'text/html'}}), headers:()=>({'Access-Control-Allow-Origin':'https://astart.test'}),...patch,
});
const make=range=>new Request('https://astart.test/gallery-original',{headers:range?{Range:range}:{}});
test('an authorized original has the stored MIME, length, filename and exact bytes; no Drive redirects',async()=>{
 const res=await serveDriveOriginal(deps())(make(),'ticket-only');
 assert.equal(res.status,200);
 assert.equal(await res.text(),'abcde');
 assert.equal(res.headers.get('Content-Type'),'image/jpeg');
 assert.match(res.headers.get('Content-Disposition'),/^attachment;.*caf%C3%A9/);
 assert.equal(res.headers.get('Cache-Control'),'private, no-store');
 assert.equal(res.headers.get('Location'),null);
 assert.equal(res.headers.get('Set-Cookie'),null);
});
test('invalid and revoked grants never read a file; inline grant cannot become an attachment',async()=>{
 let reads=0;
 const locked=serveDriveOriginal(deps({resolve:async()=>null,read:async()=>{reads++;throw Error('Unexpected')}}));
 assert.equal((await locked(make(),'broken')).status,404);
 assert.equal((await locked(make(),'ticket-only')).status,404);
 assert.equal(reads,0);
 const inline={...g,permissao:'ver'};
 const res=await serveDriveOriginal(deps({verify:async()=>inline,resolve:async()=>f}))(make(),'ticket-only');
 assert.match(res.headers.get('Content-Disposition'),/^inline/);
});
test('range supports partial bytes, rejects multiple ranges and does not forward wrong lengths',async()=>{
 let forwarded='';
 const ranged=serveDriveOriginal(deps({async read(id,range){forwarded=range;
   return new Response('cd',{status:206,headers:{'Content-Length':'2','Content-Range':'bytes 2-3/5'}})}}));
 const res=await ranged(make('bytes=2-3'),'ticket-only');
 assert.equal(res.status,206);
 assert.equal(forwarded,'bytes=2-3');
 assert.equal(await res.text(),'cd');
 assert.equal((await ranged(make('bytes=0-1,2-3'),'ticket-only')).status,416);
 const bad=serveDriveOriginal(deps({read:async()=>new Response('abcde',{headers:{'Content-Length':'4'}})}));
 assert.equal((await bad(make(),'ticket-only')).status,502);
});
