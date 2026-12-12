import assert from 'node:assert/strict';
import test from 'node:test';
import { unzipSync } from 'fflate';
import { validarPacote, gravarPacote, excedeZip, cabeZipEmMemoria, pacoteEmMemoria, LIMITE_ZIP_MEMORIA } from './src/dados/galeria-pacote.ts';

const fotos = [
  {id:'buffet-1',nome:'Buffet café.jpg',bytes:5,url:'https://test.invalid/a'},
  {id:'festa-1',nome:'Festa.jpg',bytes:6,url:'https://test.invalid/b'},
  {id:'festa-2',nome:'Vídeo legado.mp4',bytes:7,url:'https://test.invalid/c'},
];
const conteudos = ['aaaaa','bbbbbb','ccccccc'];
const ids = fotos.map((f)=>f.id);
function destino() {
  let gravados = [], publicado = null, abortado = false;
  return {
    async write(bloco) { gravados.push(Buffer.from(bloco)); },
    async abort() { abortado = true; gravados = []; },
    async close() { publicado = Buffer.concat(gravados); },
    get publicado() { return publicado; },
    get abortado() { return abortado; },
  };
}
const fetchOk = (url) => Promise.resolve(new Response(conteudos[fotos.findIndex(a=>a.url===url)]));

test('inventário une duas seções e legado, na ordem exibida, sem omitir originais', () => {
  const a = validarPacote([...fotos].reverse(), ids);
  assert.deepEqual(a,fotos);
  assert.equal(excedeZip(a),false);
  assert.equal(excedeZip([{...a[0],bytes:4_294_967_296}]),true);
  assert.throws(()=>validarPacote([...fotos.slice(0,2),{...fotos[2],url:null}], ids),/Nenhum download foi iniciado/);
  assert.throws(()=>validarPacote(fotos.slice(0,2), ids),/Atualize a galeria/);
  assert.throws(()=>validarPacote([fotos[0],fotos[1],fotos[1]], ids),/Atualize a galeria/);
});
test('ZIP completo preserva nomes, quantidade e conteúdo; progresso total só após fechar', async () => {
  const d = destino();
  const passos = [];
  await gravarPacote(fotos,d,(n,total)=>{ if(n===total) assert.ok(d.publicado); passos.push([n,total]); },fetchOk);
  const entrada = unzipSync(d.publicado);
  assert.deepEqual(Object.keys(entrada),fotos.map(a=>a.nome));
  for (const [i,a] of fotos.entries()) assert.equal(Buffer.from(entrada[a.nome]).toString(),conteudos[i]);
  assert.equal(d.abortado,false);
  assert.deepEqual(passos,[[1,3],[2,3],[3,3]]);
});
test('origem recusada, corpo truncado ou falha na gravação nunca publicam ZIP incompleto', async () => {
  for (const causa of ['404','curto','disco']) {
    const d = destino();
    const passos = [];
    const buscar = (url)=> url === fotos[1].url && causa!=='disco'
      ? Promise.resolve(causa==='404' ? new Response('inexistente',{status:404}) : new Response('curto'))
      : fetchOk(url);
    if(causa==='disco') d.close = async ()=>{ throw Error('Falha ao salvar'); };
    await assert.rejects(gravarPacote(fotos,d,(n,total)=>passos.push([n,total]),buscar));
    assert.equal(d.publicado,null);
    assert.equal(d.abortado,true);
    assert.ok(passos.every(([n,total])=>n<total));
  }
});
test('nomes repetidos são preservados sem sobrescrever outro item', async () => {
  const d=destino();
  const a=fotos.map(f=>({...f,nome:'Foto.jpg'}));
  await gravarPacote(a,d,()=>{},fetchOk);
  assert.deepEqual(Object.keys(unzipSync(d.publicado)),['Foto.jpg','Foto (2).jpg','Foto (3).jpg']);
});


test('fallback gera ZIP completo sem seletor de disco e não aceita lotes grandes', async () => {
  const inventario = validarPacote(fotos, ids);
  assert.equal(cabeZipEmMemoria(inventario), true);
  assert.equal(cabeZipEmMemoria([{...inventario[0], bytes:LIMITE_ZIP_MEMORIA}]), false);
  assert.equal(cabeZipEmMemoria([{...inventario[0], bytes:null}]), false);
  const blob = await pacoteEmMemoria(inventario, () => {}, fetchOk);
  assert.equal(blob.type, 'application/zip');
  const arquivos = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  assert.deepEqual(Object.keys(arquivos), fotos.map(f=>f.nome));
  for (const [i,f] of fotos.entries()) assert.equal(Buffer.from(arquivos[f.nome]).toString(), conteudos[i]);
  await assert.rejects(pacoteEmMemoria(inventario, () => {}, async () => new Response('x')), /tamanho|incompleto/i);
});
