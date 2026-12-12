import test from 'node:test';
import assert from 'node:assert/strict';
import {driveStorage} from '../supabase/functions/_shared/galeria-drive.ts';
const ROOT='root_01234567', SUB='sub_01234567', ITEM='item_01234567';
const type='application/vnd.google-apps.folder';
const endpoint='https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=opaque';
function mock({who='metadata', session=endpoint, ack='bytes=0-262143', broad=false, status=206, badParent=false, duplicate=false}={}) {
  let log=[];
  const fetcher=async(input,opts)=>{
    const u=new URL(input), method=opts.method??'GET';
    log.push([u.hostname,u.pathname,method,new Headers(opts.headers)]);
    assert.equal(opts.redirect, method==='PUT' ? 'manual' : 'error');
    if(u.hostname==='oauth2.googleapis.com') {
      assert.equal(opts.body.get('grant_type'),'refresh_token');
      return Response.json({access_token:'mocktok',expires_in:3600,scope:'https://www.googleapis.com/auth/drive'+(broad?'':'.file')});
    }
    assert.equal(new Headers(opts.headers).get('Authorization'),'Bearer mocktok');
    if(u.pathname.endsWith('/permissions'))return Response.json({permissions:[{type:'anyone',view:who}]});
    if(u.pathname.endsWith('/generateIds'))return Response.json({ids:[ITEM]});
    if(method==='POST' && u.pathname==='/drive/v3/files') {
      assert.deepEqual(JSON.parse(opts.body).parents,[ROOT]);
      return duplicate?new Response(null,{status:409}):Response.json({id:SUB});
    }
    if(u.pathname.endsWith(ROOT))return Response.json({id:ROOT,trashed:false,mimeType:type,inheritedPermissionsDisabled:true,capabilities:{canAddChildren:true}});
    if(u.pathname.endsWith(SUB))return Response.json({id:SUB,trashed:false,mimeType:type,parents:[badParent?'invalido':ROOT],capabilities:{canAddChildren:true}});
    if(u.pathname.endsWith(ITEM) && u.searchParams.get('alt')==='media')return new Response(status===206?'abc':null,{status,headers:{'Content-Range':status===206?'bytes 0-2/3':'bytes */3','X-Unsafe-Test':'do not relay'}});
    if(u.pathname.endsWith(ITEM))return Response.json({id:ITEM,trashed:false,parents:[SUB],size:'262145',sha256Checksum:'abc'});
    if(method==='POST')return new Response(null,{headers:{Location:session}});
    if(method==='PUT')return new Headers(opts.headers).get('Content-Range').startsWith('bytes 0-')?
      new Response(null,{status:308,headers:{Range:ack,Location:'https://example.com/do-not-follow'}}):Response.json({id:ITEM});
    throw new Error('Unexpected test endpoint');
  };
  return {log,driver:driveStorage({clientId:'client',clientSecret:'secret',refreshToken:'refresh',fetcher})};
}
test('renova uma vez para chamadas paralelas e reutiliza o token',async()=>{
  const {driver,log}=mock(); assert.deepEqual(await Promise.all([driver.reserveId(),driver.reserveId()]),[ITEM,ITEM]);
  await driver.reserveId(); assert.equal(log.filter(x=>x[0]==='oauth2.googleapis.com').length,1);
});
test('recusa aceitar credencial que teria acesso ao Drive inteiro',async()=>{
  const {driver,log}=mock({broad:true});await assert.rejects(driver.reserveId(),/autorização válida/);assert.equal(log.length,1);
});
test('provisionamento mantém mesmo ID após resposta de conflito',async()=>{
  const {driver}=mock({duplicate:true});assert.equal(await driver.createAlbum(ROOT,SUB,'Evento'),SUB);
});
test('não aceita subpasta de outro local',async()=>{
  const {driver}=mock({badParent:true});await assert.rejects(driver.createAlbum(ROOT,SUB,'Evento'),/pasta/);
});
test('acesso efetivamente público impede o início do upload',async()=>{
  const {driver,log}=mock({who:undefined}); 
  // A configuração padrão simula acesso à metadata; published simula leitura pública.
  const f=mock({who:'published'});await assert.rejects(f.driver.startUpload(ROOT,SUB,ITEM,'foto.jpeg','image/jpeg',50),/acesso público/);
  assert.equal(f.log.some(x=>x[2]==='POST'&&x[0]==='www.googleapis.com'),false);
});
test('rejeita sessão em host externo sem repassar credencial',async()=>{
  const {driver,log}=mock({session:'https://example.com/upload/drive/v3/files?upload_id=x'});await assert.rejects(driver.startUpload(ROOT,SUB,ITEM,'foto.jpeg','image/jpeg',50),/sessão/);
  assert.equal(log.some(x=>x[0]==='example.com'),false);
});
test('resposta 308 continua no byte certo e confirma o original no destino',async()=>{
  const {driver,log}=mock();let s=await driver.startUpload(ROOT,SUB,ITEM,'foto.jpeg','image/jpeg',262145);
  assert.deepEqual(await driver.writeChunk(s,0,262145,new Uint8Array(262144)),{done:false,offset:262144});
  const outcome=await driver.writeChunk(s,262144,262145,new Uint8Array(1));
  assert.equal(outcome.done,true);assert.ok(log.every(([host])=>host!=='example.com'));assert.equal((await driver.confirmUpload(ITEM,SUB,262145,'abc')).id,ITEM);
  await assert.rejects(driver.confirmUpload(ITEM,SUB,262145,'wrong'),/confirmar/);
});
test('recusa confirmação de mais bytes do que enviou',async()=>{
  const {driver}=mock({ack:'bytes=0-524287'});await assert.rejects(driver.writeChunk(endpoint,0,1048576,new Uint8Array(262144)),/posição/);
});
test('download em partes funciona com no-store e sem cabeçalhos inesperados',async()=>{
  const {driver,log}=mock();const d=await driver.readOriginal(ITEM,'bytes=0-2');
  assert.equal(d.status,206);assert.equal(await d.text(),'abc');assert.equal(d.headers.get('Content-Range'),'bytes 0-2/3');
  assert.equal(d.headers.get('cache-control'),'private, no-store');assert.equal(d.headers.get('X-Unsafe-Test'),null);
  assert.equal(log.at(-1)[3].get('Range'),'bytes=0-2');
});
test('intervalos múltiplos não são repassados',async()=>{
  const {driver,log}=mock();await assert.rejects(driver.readOriginal(ITEM,'bytes=0-3,10-20'),/Intervalo/);assert.equal(log.length,0);
});
