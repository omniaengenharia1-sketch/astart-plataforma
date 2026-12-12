import test from 'node:test';
import assert from 'node:assert/strict';
import { testarDrive } from './galeria-drive-piloto.mjs';

const root = 'root_123456';
const sub = 'sub_123456';
const img = 'img_123456';
const folder = (id, parents = [], limited = true, writable = true) => ({
  id, parents, mimeType:'application/vnd.google-apps.folder', trashed:false,
  inheritedPermissionsDisabled:limited, capabilities:{canAddChildren:writable},
});

function fake({limited = true, publicView = 'metadata', parent = root, alter = false, writable = true, laterPublic = false} = {}) {
  const actions = [];
  let bytes;
  const fetcher = async (url, opt) => {
    assert.equal(url.origin, 'https://www.googleapis.com');
    assert.equal(opt.headers.Authorization, 'Bearer fixture-token');
    const {pathname:p, searchParams:q} = url;
    const method = opt.method ?? 'GET';
    actions.push(method + ' ' + p);
    if (p.endsWith('/permissions')) {
      if (laterPublic && p.includes(root) && !q.has('pageToken')) {
        return Response.json({permissions:[],nextPageToken:'p2'});
      }
      return Response.json({permissions:[{type:'user'}, ...(p.includes(root) ? [{type:'anyone',view:laterPublic ? undefined : publicView}] : [])]});
    }
    if (p === '/drive/v3/files/' + root) return Response.json(folder(root, [], limited, writable));
    if (p === '/drive/v3/files/' + sub) return Response.json(folder(sub, [parent], false));
    if (p === '/drive/v3/files' && method === 'POST') {
      assert.deepEqual(JSON.parse(opt.body).parents,[root]);
      return Response.json({id:sub});
    }
    if (p === '/upload/drive/v3/files') {
      assert.equal(q.get('uploadType'),'multipart');
      assert.ok(opt.body.includes(Buffer.from(sub)));
      const marker = Buffer.from('Content-Type: image/png\r\n\r\n');
      const start = opt.body.indexOf(marker) + marker.length;
      const end = opt.body.indexOf(Buffer.from('\r\n--astart_'),start);
      bytes = opt.body.subarray(start,end);
      return Response.json({id:img,parents:[sub],size:String(bytes.byteLength)});
    }
    if (p === '/drive/v3/files/' + img && q.get('alt') === 'media') {
      return new Response(alter ? new Uint8Array([0]) : bytes);
    }
    throw new Error('Etapa não esperada: ' + p);
  };
  return {actions, options:{root,token:'fixture-token',fetcher}};
}
test('envia uma imagem fictícia e verifica bytes do original na subpasta', async () => {
  const f=fake();
  const r=await testarDrive(f.options);
  assert.equal(r.folderId, sub);
  assert.equal(r.fileId, img);
  assert.ok(r.bytes>0);
  assert.match(r.sha256,/^[a-f0-9]{64}$/);
  assert.equal(f.actions.filter(x=>x.startsWith('POST')).length,2);
});
for (const [name, params, message] of [
  ['sem escrita', {writable:false}, /credencial/],
  ['herança ligada', {limited:false}, /acesso limitado/],
  ['link público real', {publicView:''}, /link público/],
  ['link público na segunda página', {laterPublic:true}, /link público/],
]) {
  test(name + ' impede qualquer gravação', async () => {
    const f=fake(params);
    await assert.rejects(testarDrive(f.options),message);
    assert.equal(f.actions.some(x=>x.startsWith('POST')),false);
  });
}
test('nenhuma foto é enviada se a subpasta estiver fora do destino',async()=>{
  const f=fake({parent:'outside123'});
  await assert.rejects(testarDrive(f.options),/fora do destino/);
  assert.ok(!f.actions.includes('POST /upload/drive/v3/files'));
});
test('não anuncia sucesso se o conteúdo recebido divergir',async()=>{
  await assert.rejects(testarDrive(fake({alter:true}).options),/idêntico/);
});
test('sem autorização não chama o Drive',async()=>{
  const f=fake();
  await assert.rejects(testarDrive({...f.options,token:''}),/autorização/);
  assert.equal(f.actions.length,0);
});
