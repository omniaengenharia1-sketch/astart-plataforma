import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parametrosInstagram, validarOpcoesMeta } from './opcoes.ts';
test('reel cover is separate from video, with feed and name',()=> {
 assert.deepEqual(parametrosInstagram('reel',{capa_caminho:'c/p/capa.jpg',feed:false,audio_nome:'Original'},'https://signed.example/cover'),{cover_url:'https://signed.example/cover',share_to_feed:'false',audio_name:'Original'});
 assert.throws(()=>parametrosInstagram('reel',{capa_caminho:'c/p/capa.jpg'}));
});
test('frame and custom image cannot be combined',()=>{
 assert.deepEqual(parametrosInstagram('reel',{quadro_ms:0}),{thumb_offset:'0'});
 assert.throws(()=>validarOpcoesMeta('reel',{capa_caminho:'foo',quadro_ms:1}));
 assert.throws(()=>validarOpcoesMeta('reel',{quadro_ms:-1}));
});
test('collaborators and public users are correctly encoded',()=>{
 assert.deepEqual(parametrosInstagram('imagem',{colaboradores:['perfil1'],pessoas:[{username:'perfil2',x:.5,y:.5}],alt_text:'Uma imagem',local_id:'12345'}),{collaborators:'["perfil1"]',user_tags:'[{"username":"perfil2","x":0.5,"y":0.5}]',alt_text:'Uma imagem',location_id:'12345'});
 assert.throws(()=>validarOpcoesMeta('story',{colaboradores:['a']}));
 assert.deepEqual(parametrosInstagram('story',{pessoas:[{username:'evento'}]}),{user_tags:'[{"username":"evento"}]'});
 assert.throws(()=>validarOpcoesMeta('imagem',{pessoas:[{username:'a',x:2,y:.4}]}));
 assert.throws(()=>validarOpcoesMeta('reel',{alt_text:'x'}));
 assert.throws(()=>validarOpcoesMeta('reel',{colaboradores:['a','b','c','d']}));
});
test('existing posts without advanced options are untouched',()=>{
 for(const t of ['imagem','reel','story','carrossel'] as const) assert.deepEqual(parametrosInstagram(t),{});
});
test('mapa condicional da API nova respeita exclusão de enquete e incentivo',()=>{
 assert.deepEqual(parametrosInstagram('reel',{teste:'MANUAL',gerado_ia:true,enquete:{option_a:'Sim',option_b:'Não'},enquete_aberta:true}),{
  trial_params:'{"graduation_strategy":"MANUAL"}',is_ai_generated:'true',poll_attachment:'{"option_a":"Sim","option_b":"Não"}',is_poll_duration_extended:'true'
 });
 assert.throws(()=>validarOpcoesMeta('imagem',{enquete:{option_a:'a',option_b:'b'},incentivo_comentario:true}));
 assert.throws(()=>validarOpcoesMeta('story',{enquete:{option_a:'a',option_b:'b'}}));
});
test('adaptador envia opções na chamada real de criação, sem pedir mídia extra',async()=>{
 const {adaptadorInstagram}=await import('./instagram.ts');
 const anterior=globalThis.fetch;
 const oldDeno=(globalThis as unknown as {Deno?:unknown}).Deno;
 if (!oldDeno) (globalThis as unknown as {Deno:unknown}).Deno={env:{get:()=> 'v27.0'}};
 const chamadas:Record<string,string>[]=[];
 globalThis.fetch=async (_url,init)=>{
  chamadas.push(Object.fromEntries(init?.body as URLSearchParams)); return new Response(JSON.stringify({id:'container-teste'}),{status:200});
 };
 try{
  const ctx={conta_social_id:'conta-exemplo',plataforma:'instagram' as const,ig_user_id:'123',page_id:null,access_token:'FICTICIO'};
  const midia={ordem:0,url:'https://video.example/test.mp4',mime:'video/mp4',largura:1080,altura:1920,duracao_segundos:25};
  const r=await adaptadorInstagram.criarContainer(ctx,{tipo:'reel',legenda:'Teste',midias:[midia],opcoesMeta:{capa_caminho:'c/p/capa.jpg',feed:false},capaUrl:'https://cover.example/capa.jpg'});
  assert.equal(r.aguardarProcessamento,true);
  assert.equal(chamadas.length,1);
  assert.equal(chamadas[0]?.video_url,midia.url);
  assert.equal(chamadas[0]?.cover_url,'https://cover.example/capa.jpg');
  assert.equal(chamadas[0]?.share_to_feed,'false');
  await adaptadorInstagram.criarContainer(ctx,{tipo:'story',legenda:'Não vai',midias:[midia],opcoesMeta:{pessoas:[{username:'perfil'}]}});
  assert.equal(chamadas[1]?.media_type,'STORIES');assert.equal(chamadas[1]?.caption,undefined);
  assert.equal(chamadas[1]?.user_tags,'[{"username":"perfil"}]');
 } finally {
  globalThis.fetch=anterior;
  if(!oldDeno) delete (globalThis as unknown as {Deno?:unknown}).Deno;
 }
});
