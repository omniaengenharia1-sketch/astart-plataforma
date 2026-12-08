import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const app = 'http://localhost:4178';
const fake = 'https://galeria-fixture.invalid';
const thumb = fake + '/storage/v1/object/sign/galerias/previa.webp?token=falso';
const orig = fake + '/storage/v1/object/sign/galerias/original.png?token=falso';
const otimizada = orig.replace('/object/sign/','/render/image/sign/') + '-mobile';
const retina = orig.replace('/object/sign/','/render/image/sign/') + '-retina';
const browser = await chromium.launch({executablePath:process.env.CHROME,args:['--no-sandbox']});
try {
  const p = await browser.newPage({viewport:{width:390,height:844}});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route('https://fonts.googleapis.com/**',r=>r.fulfill({contentType:'text/css',body:''}));
  await p.route('https://fonts.gstatic.com/**',r=>r.abort());
  let originalChegou;const podeEntregar=new Promise(ok=>{originalChegou=ok;});
  let falhar=false, pedidos=0, originais=0, transformouMini=false; const medidas=[];
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/n8sAAAAASUVORK5CYII=', 'base64');
  await p.route(fake+'/**',async r=>{
    const h={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'};
    if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:h});
    const u=new URL(r.request().url());
    if(u.pathname.includes('/functions/v1/galeria')){
      const input=r.request().postDataJSON();
      if(input.acao==='previa') medidas.push(input.medida);
      return r.fulfill({headers:h,json:input.acao==='previa'?{url:input.medida===2400?retina:otimizada}:{
        galeriaId:'teste',titulo:'Teste de prévias',recado:null,capa:fake+'/storage/v1/object/sign/galerias/capa.webp?token=falso',capaItemId:null,cliente:null,quando:null,
        permiteDownload:false,favoritos:[],secoes:[],itens:[{
          id:'foto-teste',tipo:'foto',nome:'foto de teste.png',largura:2400,altura:1600,
          miniatura:thumb,poster:null,duracao:null,bytes:230000,
        }],
      }});
    }
    if(u.pathname.includes('/render/image/')&&u.pathname.includes('previa.webp'))transformouMini=true;
    if(r.request().url()===orig){originais++;}
    if([otimizada,retina].includes(r.request().url())){pedidos++;await podeEntregar;if(falhar)return r.fulfill({status:500,headers:h});}
    return r.fulfill({headers:h,contentType:'image/png',body:png});
  });
  await p.goto(app+'/g/galeria-ficticia-com-token');
  const abrir = p.getByRole('button',{name:'Abrir foto de teste.png',exact:true});
  await abrir.waitFor();
  assert.equal(await abrir.locator('img').getAttribute('src'),thumb);
  assert.equal(transformouMini,false);
  assert.equal(pedidos,0,'não baixa os originais da grade');
  await abrir.click();
  const modal=p.getByRole('dialog');
  const photo=modal.getByRole('img',{name:'foto de teste.png'});
  await photo.waitFor();
  assert.equal(await photo.getAttribute('src'),thumb);
  assert.equal(await modal.getByRole('button',{name:'Baixar esta foto'}).count(),0);
  originalChegou();
  await p.waitForFunction((o)=>Array.from(document.querySelectorAll('[role=dialog] img')).some(i=>i.src===o&&!i.getAttribute('aria-hidden')?.includes('true')&&i.naturalWidth>0),otimizada);
  assert.equal(await photo.getAttribute('src'),otimizada);
  await modal.getByRole('button',{name:'Voltar',exact:true}).click();
  // Troca de sessão do roteiro: um 500 no original conserva a miniatura.
  falhar=true;
  await p.reload();
  const falha = p.waitForResponse(r=>r.url()===otimizada&&r.status()===500);
  await abrir.click();
  await falha;
  await p.waitForFunction(()=>!document.querySelector('[role=dialog] img[aria-hidden="true"]'));
  assert.equal(await photo.getAttribute('src'),thumb);
  await modal.getByText('Mostrando a miniatura. A prévia nítida não carregou.',{exact:true}).waitFor();

  // Em Retina de desktop, apenas a foto aberta recebe a versão maior.
  await p.setViewportSize({width:1440,height:900});
  await p.addInitScript(() => Object.defineProperty(window, 'devicePixelRatio', { value: 2 }));
  await p.reload();
  falhar=false;
  await abrir.click();
  await p.waitForFunction((o)=>[...document.querySelectorAll('[role=dialog] img')].some(i=>i.src===o&&i.getAttribute('aria-hidden')==='false'&&i.naturalWidth>0),retina);
  assert.equal(await photo.getAttribute('src'),retina);
  assert.equal(await abrir.locator('img').getAttribute('src'),thumb);

  const sizes=await p.evaluate(async()=>{
    const {derivadasDe}=await import('/src/dados/derivadas.ts');
    async function derive(w,h){
      const c=document.createElement('canvas');c.width=w;c.height=h;
      const x=c.getContext('2d');x.fillStyle='#80aacc';x.fillRect(0,0,w,h);
      const source=await new Promise(ok=>c.toBlob(ok,'image/png'));
      const a=new File([source],'foto.png',{type:'image/png'});
      const result=await derivadasDe(a);
      const image=await createImageBitmap(result.miniatura);
      const data=[image.width,image.height,result.largura,result.altura,result.miniatura.type];
      image.close();return data;
    }
    return {grande:await derive(2560,1920),retrato:await derive(1800,2400),pequena:await derive(560,420)};
  });
  assert.deepEqual(sizes.grande.slice(0,4),[1280,960,2560,1920]);
  assert.deepEqual(sizes.retrato.slice(0,4),[960,1280,1800,2400]);
  assert.deepEqual(sizes.pequena.slice(0,2),[560,420]);
  assert.match(sizes.grande[4],/^image\/(webp|jpeg)$/);
  assert.deepEqual([...new Set(medidas)],[960,2400]);
  assert.equal(originais,0,'não baixa o original na lupa, nem com erro na prévia');
  assert.deepEqual(errors,[]);
  console.log('Prévias: grade sem recompressão e sem original, lupa WebP com qualidade maior, fallback e fotos novas até 1280 px.');
}finally{await browser.close();}
