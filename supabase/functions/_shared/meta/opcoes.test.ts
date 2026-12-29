import { assertEquals, assertThrows } from 'jsr:@std/assert@1';
const test = Deno.test;
const assert = { equal: assertEquals, deepEqual: assertEquals, throws: assertThrows };
Deno.env.set('META_API_VERSION', 'v26.0');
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

test('carrossel misto espera FINISHED, preserva ordem, e só então cria pai',async()=>{
 const {adaptadorInstagram,avancarCarrosselMisto,CARROSSEL_FILHOS}=await import('./instagram.ts');
 const fetchAnterior=globalThis.fetch, oldDeno=(globalThis as unknown as {Deno?:unknown}).Deno;
 if(!oldDeno)(globalThis as unknown as {Deno:unknown}).Deno={env:{get:()=> 'v26.0'}};
 const requests:{url:string;method:string;body:Record<string,string>}[]=[];
 const respostas=[{id:'101'},{status_code:'IN_PROGRESS'},{status_code:'FINISHED'},{id:'102'},{id:'103'}];
 globalThis.fetch=async(url,init)=>{requests.push({url:String(url),method:init?.method??'GET',body:init?.body?Object.fromEntries(init.body as URLSearchParams):{}});const d=respostas.shift();if(!d)throw Error('chamada extra');return new Response(JSON.stringify(d),{status:200});};
 try{
  const ctx={conta_social_id:'conta-ficticia',plataforma:'instagram' as const,ig_user_id:'123',page_id:null,access_token:'FICTICIO'};
  const entrada={tipo:'carrossel' as const,legenda:'Pai',midias:[{ordem:0,url:'https://example.test/1.mp4',mime:'video/mp4',largura:1080,altura:1920,duracao_segundos:15},{ordem:1,url:'https://example.test/2.jpg',mime:'image/jpeg',largura:1080,altura:1080,duracao_segundos:null}]};
  let r=await adaptadorInstagram.criarContainer(ctx,entrada);
  assert.equal(r.containerId,CARROSSEL_FILHOS);assert.deepEqual(r.children,['101']);assert.equal(requests[0]?.body.media_type,'VIDEO');
  r=await avancarCarrosselMisto(ctx,entrada,r.children!);
  assert.equal(r.containerId,CARROSSEL_FILHOS);assert.equal(requests.length,2);
  r=await avancarCarrosselMisto(ctx,entrada,r.children!);
  assert.equal(r.containerId,CARROSSEL_FILHOS);assert.deepEqual(r.children,['101','102']);assert.equal(requests[3]?.body.image_url,entrada.midias[1]?.url);
  r=await avancarCarrosselMisto(ctx,entrada,r.children!);
  assert.equal(r.containerId,'103');assert.equal(requests[4]?.body.children,'101,102');assert.equal(requests[4]?.body.caption,'Pai');
  assert.equal(r.aguardarProcessamento,true);assert.equal(requests.some(x=>x.url.includes('media_publish')),false);
 }finally{globalThis.fetch=fetchAnterior;if(!oldDeno)delete(globalThis as unknown as {Deno?:unknown}).Deno;}
});

test('Reel Facebook experimental usa protocolo próprio e exige confirmação explícita', async()=>{
 const {criarReelFacebook,verificarReelFacebook,finalizarReelFacebook,idReelFacebook,conferirReelFacebook}=await import('./facebook-reel.ts');
 const fetchAnterior=globalThis.fetch, oldDeno=(globalThis as unknown as {Deno?:unknown}).Deno;
 if(!oldDeno)(globalThis as unknown as {Deno:unknown}).Deno={env:{get:()=> 'v26.0'}};
 const resposta=[{video_id:'101'},{success:true},{status:{video_status:'ready',publishing_phase:{publish_status:'draft'}}},{success:true},{status:{video_status:'ready',publishing_phase:{publish_status:'published'}}}];
 const requests:{url:string;method:string;body:Record<string,string>;headers:Headers}[]=[];
 globalThis.fetch=async(url,init)=>{requests.push({url:String(url),method:init?.method??'GET',body:init?.body?Object.fromEntries(init.body as URLSearchParams):{},headers:new Headers(init?.headers)});const d=resposta.shift();if(!d)throw Error('chamada extra');return new Response(JSON.stringify(d),{status:200});};
 try{
   const m={ordem:0,url:'https://example.test/reel.mp4',mime:'video/mp4',largura:1080,altura:1920,duracao_segundos:15};
   assert.throws(()=>conferirReelFacebook({...m,duracao_segundos:91}));
   const r=await criarReelFacebook('123','FICTICIO',m);
   assert.equal(idReelFacebook(r.containerId),'101');assert.equal(r.aguardarProcessamento,true);assert.equal(requests[0]?.body.upload_phase,'start');
   assert.equal(requests[1]?.url,'https://rupload.facebook.com/video-upload/v26.0/101');assert.equal(requests[1]?.headers.get('file_url'),m.url);
   assert.equal(JSON.stringify(r.registros).includes(m.url),false);
   assert.equal((await verificarReelFacebook('FICTICIO','101')).estado,'pronto');
   const f=await finalizarReelFacebook('123','FICTICIO','101','Legenda');assert.equal(f.aguardarConfirmacao,true);assert.equal(requests[3]?.body.video_state,'PUBLISHED');
   assert.equal((await verificarReelFacebook('FICTICIO','101')).estado,'publicado');
 }finally{globalThis.fetch=fetchAnterior;if(!oldDeno)delete(globalThis as unknown as {Deno?:unknown}).Deno;}
});
