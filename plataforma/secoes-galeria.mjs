import assert from 'node:assert/strict';
import { abrirNavegador } from './navegador.mjs';
const b = await abrirNavegador();
try {
 const ctx = await b.newContext({viewport:{width:1440,height:1000},colorScheme:'dark'});
 await ctx.route('https://fonts.googleapis.com/**',r=>r.fulfill({contentType:'text/css',body:''}));
 const p = await ctx.newPage();
 await p.goto('http://localhost:4178/',{waitUntil:'networkidle'});
 await p.fill('input[type=email]','raquel@astartstudio.com.br');
 await p.fill('input[type=password]','x');
 await p.click('button[type=submit]');
 await p.getByRole('link',{name:'Clientes',exact:true}).click();
 await p.locator('.font-bold:has-text("Chopp do Barbudo"):visible').first().click();
 await p.getByRole('link',{name:'Galeria',exact:true}).first().click();
 await p.getByRole('button', { name: /Captação na fábrica/ }).first().click();
 for(const nome of ['Festa','Buffet','Decoração']){
   await p.getByLabel('Nome da seção').fill(nome);
   await p.getByRole('button',{name:'Criar seção',exact:true}).click();
   await p.getByText(`Seção “${nome}” criada.`,{exact:true}).waitFor();
 }
 const caixas=p.getByRole('checkbox',{name:/para organizar/i});
 assert.ok(await caixas.count()>=3);
 for(const [name,index] of [['Festa',0],['Buffet',1],['Decoração',2]]){
   await caixas.nth(index).check();
   await p.getByLabel('Mover seleção para').selectOption({label:name});
   await p.getByRole('button',{name:/mover 1 selecionadas/i}).click();
   await p.getByText('1 arquivo movido.',{exact:true}).waitFor();
 }
 await p.getByLabel('Enviar arquivos para').selectOption({label:'Buffet'});
 await p.locator('input[type=file]').setInputFiles('public/exemplo/foto-01.jpg');
 await p.getByText('1 arquivo subiu.',{exact:true}).waitFor();
 // O mock não compartilha estado entre a equipe e um cliente que abre
 // uma página nova. Semeia a mesma ideia no módulo mock, apenas no teste.
 await p.route('**/src/dados/mock.ts*', async (route) => {
   const resp = await route.fetch();
   const fonte = await resp.text();
   const fixture = `
const galTesteSecoes = albumExemplo('gal-1');
   const festaTeste = criarSecaoGaleriaExemplo('gal-1','Festa');
   const buffetTeste = criarSecaoGaleriaExemplo('gal-1','Buffet');
   const decorTeste = criarSecaoGaleriaExemplo('gal-1','Decoração');
   moverParaSecaoExemplo('gal-1',[galTesteSecoes.itens[0].id],festaTeste.id);
   moverParaSecaoExemplo('gal-1',[galTesteSecoes.itens[1].id,galTesteSecoes.itens[3].id],buffetTeste.id);
   moverParaSecaoExemplo('gal-1',[galTesteSecoes.itens[2].id],decorTeste.id);
`;
   await route.fulfill({response:resp,body:fonte+fixture});
 });
 await p.goto('http://localhost:4178/g/exemplo-gal-1',{waitUntil:'networkidle'});
 const nav=p.getByRole('navigation',{name:'Seções da galeria'});
 await nav.waitFor();
 await p.locator('figure').nth(7).waitFor();
 assert.equal(await p.locator('figure').count(),8);
 await nav.getByRole('button',{name:'Buffet 2',exact:true}).click();
 await p.locator('figure').nth(1).waitFor();
 assert.equal(await p.locator('figure').count(),2);
 assert.equal(await p.getByRole('button',{name:'Baixar tudo em alta',exact:true}).count(),1);
 await p.setViewportSize({width:390,height:844});
 await nav.getByRole('button',{name:'Decoração 1',exact:true}).click();
 await p.locator('figure').first().waitFor();
 assert.equal(await p.locator('figure').count(),1);
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390);
 if (process.env.PREVIA_SECOES) { await p.setViewportSize({width:1200,height:820}); await nav.getByRole("button",{name:"Buffet 2",exact:true}).click(); await p.locator("figure").nth(1).waitFor(); await nav.scrollIntoViewIfNeeded();  await p.evaluate(()=>window.scrollTo({top:document.querySelector("nav[aria-label=\"Seções da galeria\"]").getBoundingClientRect().top+scrollY-120,behavior:"instant"})); await p.screenshot({path:process.env.PREVIA_SECOES,animations:"disabled"}); }
 console.log('seções no navegador: criar, mover, enviar e filtrar em um link passaram');
} finally { await b.close(); }
