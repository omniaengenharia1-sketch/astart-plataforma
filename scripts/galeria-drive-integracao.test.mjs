import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {test} from 'node:test';
import {driveCredentialBox} from '../supabase/functions/_shared/galeria-drive-oauth.ts';

const requireFromApp=createRequire(new URL('../plataforma/package.json',import.meta.url));
const {build}=requireFromApp('esbuild');
const {unzipSync}=requireFromApp('fflate');
const {gravarPacote,validarPacote}=await import('data:text/javascript;base64,'+Buffer.from((await build({
  entryPoints:['plataforma/src/dados/galeria-pacote.ts'],bundle:true,write:false,format:'esm',platform:'node',
})).outputFiles[0].text).toString('base64'));
const uid=(n)=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');

test('fluxo pelo link: envia originais fictícios, abre prévia, baixa foto e ZIP misto e respeita revogação',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'astart-drive-fixture-'));
  const saved=new Map(), registros=new Map(), pendentes=new Map(), drives=new Map(), uploads=new Map();
  const supabase='https://db.example.test', site='https://app.astartstudio.com.br';
  const raiz='Raiz_teste_privada', pasta='Pasta_teste_privada', galeria=uid(1), link=uid(2), pessoa=uid(3), sessao=uid(4);
  const bearer='eyJhbGciOiJub25lIn0.'+Buffer.from(JSON.stringify({sub:pessoa,session_id:sessao,role:'authenticated'})).toString('base64url')+'.signature';
  const segredo=Buffer.alloc(32,7).toString('base64url');
  const config={SUPABASE_URL:supabase,SUPABASE_SERVICE_ROLE_KEY:'fixture-role',
     DRIVE_OAUTH_CLIENT_ID:'fixture-client',DRIVE_OAUTH_CLIENT_SECRET:'fixture-secret',DRIVE_OAUTH_ROOT_ID:raiz,
     DRIVE_OAUTH_ENCRYPTION_KEY:segredo,DRIVE_MEDIA_SIGNING_KEY:Buffer.alloc(32,8).toString('base64url')};
  const envelope=await (await driveCredentialBox(segredo,'db.example.test:fixture-client')).seal('fixture-refresh');
  let fn,numero=0,revogado=false,permite=true,downloads=0;
  const fixturePng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=','base64');
  const legado={id:uid(8),tipo:'video',nome:'Legado.mp4',caminho:galeria+'/orig/legado',bytes:4,miniatura:null,poster:null};
  const JS=(x,status=200,extra={})=>Response.json(x,{status,headers:extra});
  globalThis.Deno={env:{get:k=>config[k]},serve:f=>{fn=f;}};
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async(input,opt)=>{
    const url=new URL(typeof input==='string'||input instanceof URL?input:input.url);
    const {hostname,pathname}=url;
    const handle=opt?.method;
    if(hostname==='oauth2.googleapis.com') return JS({access_token:'fixture-access', expires_in:3600});
    if(hostname==='www.googleapis.com'){
      if(pathname.endsWith('generateIds'))return JS({ids:['Drive_file_'+ ++numero]});
      if(pathname.endsWith('/permissions'))return JS({permissions:[{type:'user'}]});
      if(pathname==='/upload/drive/v3/files'){
        if(handle==='POST'){
          const m=JSON.parse(opt.body);uploads.set(m.id, {m,partes:[]});
          return JS({},200,{Location:'https://www.googleapis.com/upload/drive/v3/files?upload_id='+m.id});
        }
        const id=url.searchParams.get('upload_id'),p=uploads.get(id);
        p.partes.push(Buffer.from(opt.body));const bytes=Buffer.concat(p.partes);
        if(bytes.length<+new Headers(opt.headers).get('Content-Range').split('/')[1])
          return new Response(null,{status:308,headers:{Range:'bytes=0-'+(bytes.length-1)}});
        drives.set(id,{bytes,m:p.m});
        return JS({id});
      }
      const id=pathname.split('/').at(-1);
      if(id===raiz||id===pasta)return JS({id,trashed:false,mimeType:'application/vnd.google-apps.folder',
        inheritedPermissionsDisabled:true,capabilities:{canAddChildren:true},parents:id===pasta?[raiz]:[]});
      const store=drives.get(id);
      if(!store) return JS({},404);
      if(url.searchParams.get('alt')==='media')return new Response(store.bytes,{headers:{'Content-Length':String(store.bytes.length)}});
      const hash=Buffer.from(await crypto.subtle.digest('SHA-256',store.bytes)).toString('hex');
      return JS({id,trashed:false,size:String(store.bytes.length),parents:[pasta],sha256Checksum:hash,mimeType:store.m.mimeType});
    }
    if(url.origin!==supabase) throw new Error('Rede externa não permitida no teste: '+url.origin);
    if(pathname==='/auth/v1/user')return JS({id:pessoa,aud:'authenticated'});
    if(pathname.startsWith('/storage/v1/object/galerias/')){
      const path=pathname.split('/galerias/')[1];
      saved.set(path,opt.body);return JS({Key:path,Id:uid(90)});
    }
    if(pathname==='/storage/v1/object/sign/galerias'){
      const {paths}=JSON.parse(opt.body);
      return JS(paths.map(path=>({path,signedURL:'/object/sign/galerias/'+path+'?token=synthetic'})));
    }
    if(pathname.startsWith('/storage/v1/object/sign/galerias/'))
      return JS({signedURL:'/object/sign/galerias/'+pathname.split('/galerias/')[1]+'?token=synthetic'});
    const rpc=pathname.split('/').at(-1), p=JSON.parse(opt?.body??'{}');
    switch(rpc){
      case 'drive_oauth_ler':return JS([{raiz,token_cifrado:envelope}]);
      case 'drive_galeria_destino':return JS(p.p_sessao===sessao&&p.p_galeria===galeria?[{pasta_id:pasta}]:[]);
      case 'drive_galeria_registrar_envio':pendentes.set(p.p_item,p);return JS(null);
      case 'drive_galeria_concluir_envio':{
        const j=pendentes.get(p.p_item);
        assert(saved.has(j.p_mini)&&saved.has(j.p_previa));
        registros.set(p.p_item,{id:p.p_item,nome:p.p_nome,bytes:p.p_bytes,caminho:galeria+'/drive/'+p.p_item,
          miniatura:j.p_mini,poster:j.p_previa,tipo:'foto',arquivo_id:j.p_arquivo,mime:p.p_mime,pasta_id:pasta});
        return JS(p.p_item);
      }
      case 'galeria_por_token':{
        if(revogado||p.p_token!=='fixture-token-suficiente')return JS(null);
        const itens=[...registros.values()].map(({arquivo_id,mime,pasta_id,...rest})=>rest).concat(legado);
        return JS({galeriaId:galeria,titulo:'Galeria fictícia',itens,permiteDownload:permite,favoritos:[]});
      }
      case 'secoes_do_album':return JS({secoes:[{id:'1',nome:'Retratos'},{id:'2',nome:'Paisagens'}],
        porItem:Object.fromEntries([...registros.keys()].map((id,i)=>[id,String(i+1)]))});
      case 'drive_galeria_link_bilhete':return JS(permite&&!revogado?link:null);
      case 'registrar_download_galeria':downloads++;return JS(null);
      case 'drive_galeria_original_por_link':{
        if(revogado||p.p_link!==link||p.p_galeria!==galeria||(p.p_baixar&&!permite))return JS([]);
        const r=registros.get(p.p_item);
        return JS(r?[{arquivo_id:r.arquivo_id,pasta_id:pasta,bytes:r.bytes,nome:r.nome,mime:r.mime}]:[]);
      }
      default:throw new Error('Rota não simulada: '+pathname);
    }
  };
  try{
    const edge=async(name)=>{
      const out=join(dir,name+'.mjs');
      const sdk=requireFromApp.resolve('@supabase/supabase-js').replace('index.cjs','index.mjs');
      await build({entryPoints:[`supabase/functions/${name}/index.ts`],outfile:out,bundle:true,
        platform:'node',format:'esm',alias:{'jsr:@supabase/supabase-js@2':sdk}});
      await import(pathToFileURL(out));return fn;
    };
    const enviar=await edge('galeria-drive-itens');
    const galeriaPublica=await edge('galeria');
    const download=await edge('galeria-drive-arquivo');
    for(const name of ['Retrato.png','Paisagem.png']){
      const form=new FormData();
      form.set('original',new File([fixturePng],name,{type:'image/png'}));
      form.set('mini',new File(['mini'],'mini.webp',{type:'image/webp'}));
      form.set('previa',new File(['previa'],'previa.webp',{type:'image/webp'}));
      form.set('largura',name.startsWith('Retrato')?'1000':'2000');
      form.set('altura',name.startsWith('Retrato')?'2000':'1000');
      const r=await enviar(new Request(supabase+'/functions/v1/galeria-drive-itens?acao=subir&galeria='+galeria,
        {method:'POST',headers:{Origin:site,Authorization:'Bearer '+bearer},body:form}));
      assert.equal(r.status,200,await r.text());
    }
    const pedir=(acao,item)=>galeriaPublica(new Request(supabase+'/functions/v1/galeria',{
      method:'POST',headers:{Origin:site,'Content-Type':'application/json'},
      body:JSON.stringify({token:'fixture-token-suficiente',acao,item,medida:1600}),
    }));
    const album=await (await pedir('abrir')).json();
    assert.equal(album.itens.length,3);
    assert.equal(album.secoes.length,2);
    const id=album.itens[0].id;
    const preview=await (await pedir('previa',id)).json();
    assert(preview.derivadaDrive&&preview.url.includes('/previa/')&&!preview.url.includes('googleapis'));
    assert.equal(downloads,0);
    const {arquivos:[foto]}=await (await pedir('baixar',id)).json();
    assert.equal(new URL(foto.url).hostname,'db.example.test');
    const fotoResposta=await download(new Request(foto.url,{headers:{Origin:site}}));
    assert.equal(fotoResposta.status,200);
    assert.match(fotoResposta.headers.get('Content-Disposition'),/^attachment/);
    assert.deepEqual(Buffer.from(await fotoResposta.arrayBuffer()),fixturePng);
    assert.equal(downloads,1);

    const todos=await (await pedir('baixar')).json();
    const chunks=[];
    await gravarPacote(validarPacote(todos.arquivos,album.itens.map(i=>i.id)),
      {write:x=>chunks.push(Buffer.from(x)),close:()=>{},abort:()=>assert.fail('ZIP incompleto')},
      ()=>{},u=>u.includes('/functions/v1/')?download(new Request(u)):Promise.resolve(new Response('1234')));
    const zip=unzipSync(Buffer.concat(chunks));
    assert.deepEqual(Object.keys(zip),['Retrato.png','Paisagem.png','Legado.mp4']);
    assert.deepEqual(Buffer.from(zip['Paisagem.png']),fixturePng);
    permite=false;
    assert.equal((await pedir('baixar',id)).status,403);
    assert.equal((await download(new Request(foto.url))).status,404);
    permite=true;revogado=true;
    assert.equal((await download(new Request(foto.url))).status,404);
  }finally{
    globalThis.fetch=originalFetch;
    delete globalThis.Deno;
    await rm(dir,{recursive:true,force:true});
  }
});
