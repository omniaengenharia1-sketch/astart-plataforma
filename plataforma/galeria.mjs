// O caminho inteiro da galeria: a equipe abre, o cliente abre pelo portal, e
// o link sem conta abre a mesma coisa sem login nenhum.
import { abrirNavegador } from './navegador.mjs';
const SAIDA = './tiros';
const b = await abrirNavegador();
const problemas = [];
const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: 'dark', deviceScaleFactor: 2 });
const p = await ctx.newPage();
p.on('pageerror', (e) => problemas.push('erro: ' + e.message));
p.on('console', (m) => { if (m.type() === 'error') problemas.push('console: ' + m.text()); });
const limpo = async () => (await p.locator('body').innerText()).toLowerCase().replace(/ /g, ' ');
async function entrar(email) {
  await p.fill('input[type="email"]', email);
  await p.fill('input[type="password"]', 'x');
  await p.click('button[type="submit"]');
  await p.waitForLoadState('networkidle');
}

// --- equipe
await p.goto('http://localhost:4178/', { waitUntil: 'networkidle' });
await entrar('raquel@astartstudio.com.br');
await p.getByRole('link', { name: 'Clientes', exact: true }).click();
await p.locator('.font-bold:has-text("Chopp do Barbudo"):visible').first().click();
await p.waitForTimeout(300);
await p.getByRole('link', { name: 'Galeria' }).first().click();
await p.waitForLoadState('networkidle');
const equipe = await limpo();
// "8 itens" e nao "7 fotos": o cartao passou a contar foto e video juntos, como
// na referencia do Pixieset que a dona mandou. A contagem continua cobrada —
// trocar o rotulo sem continuar conferindo o numero seria afrouxar o teste.
for (const esperado of ['captação na fábrica', 'nova galeria', '8 itens']) {
  if (!equipe.includes(esperado)) problemas.push(`a aba da equipe nao mostra "${esperado}"`);
}
// A CAPA CARREGOU DE VERDADE?
//
// LIMITE HONESTO desta verificacao: em modo exemplo o `sb` e nulo, entao
// `galeriasDoCliente` devolve o mock e o codigo que ASSINA a capa nao roda.
// Quebrei a assinatura de proposito e este roteiro passou — ele pega capa que
// nao carrega por caminho errado ou arquivo ausente, nao o defeito de
// assinatura. Esse so aparece contra o Supabase de verdade, e quem o pega e
// abrir a tela depois do deploy (com `scripts/conferir-publicado.mjs` dizendo
// que o deploy chegou).
//
// `galerias_do_cliente` devolve a capa como CAMINHO no balde privado, e o
// cartao punha esse caminho direto no `src`. O navegador mostrava o icone de
// imagem quebrada. Esteve assim desde a 0034 e passou por tipo, por build e
// por olho — porque a capa era uma faixa fina e escura, e faixa escura
// quebrada parece faixa escura.
//
// `naturalWidth` e a unica pergunta que pega isso: ela e 0 quando a imagem nao
// carregou, qualquer que seja o motivo. Comparar o `src` com uma expressao
// aceitaria um endereco bem formado que devolve 404.
const capas = await p.locator('article img').all();
if (capas.length === 0) {
  problemas.push('nenhum cartao de colecao tem capa');
} else {
  for (const img of capas) {
    // ESPERA carregar, nao le `naturalWidth` na hora. A primeira versao desta
    // verificacao lia direto e reprovou uma capa que estava certa: `naturalWidth`
    // e 0 ate a imagem terminar de decodificar, e com `loading="lazy"` isso
    // acontece depois do `networkidle`. Guarda que acusa o inocente custa a
    // mesma confianca que guarda que nao acusa ninguem.
    const estado = await img
      .evaluate(
        (e) =>
          new Promise((ok) => {
            const responder = () =>
              ok({ largura: e.naturalWidth, src: (e.getAttribute('src') ?? '').slice(0, 80) });
            if (e.complete) return responder();
            e.addEventListener('load', responder, { once: true });
            e.addEventListener('error', responder, { once: true });
            setTimeout(responder, 8000);
          }),
      )
      .catch(() => ({ largura: 0, src: '(nao consegui ler)' }));

    if (estado.largura === 0) {
      problemas.push(`a capa da colecao nao carregou (src: "${estado.src}")`);
    }
  }
}

await p.screenshot({ path: `${SAIDA}/18-galeria-equipe.png`, fullPage: true });

// abre a galeria: grade de conferencia + envio + link
await p.getByRole('button', { name: /Captação na fábrica/ }).first().click();
await p.waitForTimeout(500);
const aberta = await limpo();
for (const esperado of ['subir arquivos', 'link do cliente', 'arraste fotos e vídeos aqui']) {
  if (!aberta.includes(esperado)) problemas.push(`a galeria aberta nao mostra "${esperado}"`);
}
if ((await p.locator('img[alt^="ASTART_padaria"]').count()) < 5) {
  problemas.push('a grade de conferencia nao carregou as miniaturas');
}
await p.screenshot({ path: `${SAIDA}/19-galeria-aberta.png`, fullPage: true });

// SEÇÕES (0094)
//
// A dona: "queria que eu pudesse separar: festa, buffet, decoração. No
// Pixieset dá." A galeria de exemplo vem com duas secoes e tres fotos soltas,
// para a grade dividida ser o caso normal e nao o caso raro.
//
// Os titulos sao flex com dois <span>, e `innerText` separa item de flex com
// quebra de linha — por isso as buscas aceitam qualquer espaco entre as
// palavras, em vez de um espaco exato que passaria so por acidente.
{
  const tem = async (re) => re.test((await limpo()).replace(/\s+/g, ' '));
  for (const [re, oque] of [
    [/seções/, 'o titulo "Seções"'],
    [/produção · 4 fotos/, 'a secao "Produção" com a conta de 4'],
    [/making of · 1 foto/, 'a secao "Making of" com a conta de 1'],
    [/sem seção · 3 fotos/, 'as 3 fotos soltas em "Sem seção"'],
    [/subir para/, 'a escolha de para onde subir'],
  ]) {
    if (!(await tem(re))) problemas.push(`a galeria aberta nao mostra ${oque}`);
  }

  // CRIAR. E a nova ja fica escolhida como destino do envio: quem cria
  // "Decoração" vai subir as fotos da decoracao em seguida.
  await p.getByLabel('Nome da nova seção').fill('Decoração');
  await p.getByRole('button', { name: 'Criar seção' }).click();
  await p.waitForTimeout(400);
  if (!(await tem(/decoração · 0 fotos/))) problemas.push('criar a secao nao fez ela aparecer na grade, vazia');
  if (!(await tem(/seção "decoração" criada/))) problemas.push('criar a secao nao avisou na tela');
  const destino = ((await p.locator('#gal-secao-envio option:checked').textContent()) ?? '').trim();
  if (destino !== 'Decoração') {
    problemas.push(`depois de criar, "subir para" devia estar em Decoração; esta em "${destino}"`);
  }

  // A FOTO NASCE NA SEÇÃO ESCOLHIDA. Sabotei a tela para subir sempre sem
  // seção e o roteiro passou — porque ninguém subia nada. Agora sobe: um JPEG
  // de 1x1 (o mesmo do roteiro do compositor), e a conta de "Decoração" tem de
  // sair de 0 para 1.
  const fotos = () => p.locator('li[class*="group/foto"]').count();
  const antesDoEnvio = await fotos();
  await p.locator('input[type=file]').first().setInputFiles({
    name: 'decoracao_mesa.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from(
      '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwcJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPDs0NDP/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAVEAEBAAAAAAAAAAAAAAAAAAAAAf/EABUBAQEAAAAAAAAAAAAAAAAAAAAB/8QAFREBAQAAAAAAAAAAAAAAAAAAAAH/2gAMAwEAAhEDEQA/AJQA/9k=',
      'base64',
    ),
  });
  await p.waitForTimeout(1500);
  if ((await fotos()) !== antesDoEnvio + 1) {
    problemas.push(`subir uma foto devia dar ${antesDoEnvio + 1} na grade, deu ${await fotos()}`);
  }
  if (!(await tem(/decoração · 1 foto/))) problemas.push('a foto subiu, mas nao nasceu em "Decoração" — a secao escolhida foi ignorada');

  // NOME REPETIDO RECUSA, sem distinguir maiuscula — e com recado.
  await p.getByLabel('Nome da nova seção').fill('decoração');
  await p.getByRole('button', { name: 'Criar seção' }).click();
  await p.waitForTimeout(400);
  if (!(await tem(/já existe uma seção/))) problemas.push('"decoração" repetida entrou, ou entrou sem recado');

  // MOVER. A verificacao e pela CONTA no titulo da secao e pela conta total
  // de fotos: mover nao pode criar nem sumir com foto nenhuma.
  const antes = await fotos();
  await p.getByRole('button', { name: 'Mover fotos entre seções' }).click();
  await p.waitForTimeout(200);
  // Uma foto de "Sem seção", de proposito: e o caso real (a foto subiu solta e
  // depois a dona a encaixa). E e o que deixa a conta la embaixo conferivel.
  const selecionar = p.locator('section[aria-label="Sem seção"] li button[aria-label^="Selecionar "]');
  if ((await selecionar.count()) === 0) {
    problemas.push('no modo de selecao nenhuma foto virou selecionavel');
  } else {
    // Durante a selecao, "tirar" e "capa" SOMEM da miniatura: tocar para
    // mover nao pode apagar uma foto por engano.
    if ((await p.locator('li button[aria-label^="Tirar "]').count()) !== 0) {
      problemas.push('o "tirar" continua na miniatura durante a selecao — tocar para mover pode apagar');
    }
    await selecionar.first().click();
    await p.waitForTimeout(150);
    if ((await p.locator('li button[aria-label^="Selecionar "][aria-pressed="true"]').count()) !== 1) {
      problemas.push('tocar na foto no modo de selecao nao a marcou');
    }
    await p.getByLabel('Mover para a seção').selectOption({ label: 'Decoração' });
    await p.getByRole('button', { name: 'Mover', exact: true }).click();
    await p.waitForTimeout(500);
    if (!(await tem(/decoração · 2 fotos/))) problemas.push('a foto movida nao apareceu em "Decoração"');
    if (!(await tem(/1 foto foi para "decoração"/))) problemas.push('mover nao avisou na tela');
    if (!(await tem(/sem seção · 2 fotos/))) problemas.push('a foto movida continua contada em "Sem seção"');
    if ((await fotos()) !== antes) problemas.push(`mover mudou a quantidade de fotos: ${antes} -> ${await fotos()}`);
  }

  // REORDENAR (0095): "Decoração" nasceu por ultimo e vai para primeiro, um
  // passo por vez. A verificacao e a ORDEM dos titulos na grade, nao o
  // recado — e a seta "para antes" da primeira tem de ficar desligada.
  const ordemDosTitulos = async () =>
    (await p.locator('section h4').allInnerTexts()).map((t) => t.toLowerCase().replace(/\s+/g, ' ').split(' ·')[0]);
  if ((await ordemDosTitulos()).join(',') !== 'produção,making of,decoração,sem seção') {
    problemas.push(`antes de reordenar, a ordem era ${(await ordemDosTitulos()).join(',')}`);
  }
  await p.getByRole('button', { name: 'Mover a seção Decoração para antes' }).click();
  await p.waitForTimeout(300);
  await p.getByRole('button', { name: 'Mover a seção Decoração para antes' }).click();
  await p.waitForTimeout(300);
  if ((await ordemDosTitulos()).join(',') !== 'decoração,produção,making of,sem seção') {
    problemas.push(`depois de duas setas, a ordem ficou ${(await ordemDosTitulos()).join(',')}`);
  }
  if (!(await p.getByRole('button', { name: 'Mover a seção Decoração para antes' }).isDisabled())) {
    problemas.push('a primeira secao ainda oferece "para antes"');
  }

  // RENOMEAR (0095): o nome muda no titulo da grade, e o nome de OUTRA secao
  // e recusado com recado.
  await p.getByRole('button', { name: 'Renomear a seção Decoração' }).click();
  await p.getByLabel('Novo nome da seção Decoração').fill('produção');
  await p.getByRole('button', { name: 'Salvar nome' }).click();
  await p.waitForTimeout(300);
  if (!(await tem(/já existe uma seção/))) problemas.push('renomear para o nome de outra secao passou sem recado');
  await p.getByLabel('Novo nome da seção Decoração').fill('Mesa posta');
  await p.getByRole('button', { name: 'Salvar nome' }).click();
  await p.waitForTimeout(400);
  if (!(await tem(/mesa posta · 2 fotos/))) problemas.push('renomear nao mudou o titulo da secao na grade');
  if (await tem(/decoração · /)) problemas.push('o nome antigo continua na grade depois de renomear');
  if (!(await tem(/"decoração" virou "mesa posta"/))) problemas.push('renomear nao avisou na tela');

  // REMOVER A SECAO: pop-up que diz que as fotos FICAM, e elas ficam mesmo.
  // Pelo nome novo OU pelo antigo: se renomear falhou, o problema ja esta
  // anotado acima, e o roteiro segue para cobrar o resto em vez de estourar.
  await p.getByRole('button', { name: /^Remover a seção (Mesa posta|Decoração)$/ }).click();
  await p.waitForTimeout(250);
  const dialogo = p.getByRole('dialog');
  if ((await dialogo.count()) === 0) {
    problemas.push('remover a secao nao abriu pop-up de confirmacao');
  } else {
    const txt = (await dialogo.innerText()).toLowerCase().replace(/\s+/g, ' ');
    if (!/continua(m)? na galeria/.test(txt)) problemas.push('o pop-up nao diz que as fotos ficam na galeria');
    await dialogo.getByRole('button', { name: 'Remover a seção' }).click();
    await p.waitForTimeout(500);
  }
  if (await tem(/mesa posta · /)) problemas.push('a secao removida continua na grade');
  if ((await fotos()) !== antes) {
    problemas.push(`REMOVER A SECAO MUDOU A QUANTIDADE DE FOTOS: ${antes} -> ${await fotos()}`);
  }
  // 3 soltas de origem + 1 que subiu + 1 movida, todas soltas de novo.
  if (!(await tem(/sem seção · 4 fotos/))) problemas.push('as fotos da secao removida nao voltaram para "Sem seção"');
  await p.screenshot({ path: `${SAIDA}/19b-galeria-secoes.png`, fullPage: true });
}

// A EQUIPE CONSEGUE ESCOLHER A CAPA?
//
// A dona perguntou "como eu seleciono a foto de capa?" e a resposta era: nao
// consegue. O botao existia — dentro da lupa — e a lupa so abre no modo
// cliente. Entao havia funcao no banco, funcao na api, botao na tela, e
// NENHUM caminho da equipe ate ele. A capa da entrega de verdade era a
// primeira foto, por falta de caminho.
//
// Nenhuma verificacao pegava isso porque todas perguntavam "o botao existe?".
// Esta pergunta "da para chegar nele a partir da tela da equipe?", que e outra
// coisa — e e a que importa.
{
  const naFoto = p.locator('li button', { hasText: /^capa$/ });
  const quantos = await naFoto.count();
  if (quantos === 0) {
    problemas.push('a equipe nao tem como escolher a capa na grade de conferencia');
  } else {
    // Clicar troca mesmo? Depois de trocar, a foto escolhida fica marcada.
    await naFoto.first().click();
    await p.waitForTimeout(700);
    const marcadas = await p.locator('li button[aria-pressed="true"]').count();
    if (marcadas !== 1) problemas.push(`depois de escolher a capa, ${marcadas} fotos ficaram marcadas (esperava 1)`);
    const depois = await limpo();
    if (!depois.includes('virou a capa')) problemas.push('trocar a capa nao avisou nada na tela');
  }
}

// TIRAR UMA FOTO DA GALERIA (0089)
//
// A dona: "conseguir apagar foto das galerias, as vezes mando foto errada".
// Antes disto os dois botoes destrutivos eram tirar do ar e apagar a entrega
// INTEIRA — mandar uma foto errada num ensaio de 60 custava refazer tudo.
//
// A verificacao e pela CONTA de fotos na grade, nao pelo recado na tela: um
// recado dizendo "saiu" com a foto ainda la e exatamente o defeito que isto
// precisa pegar.
{
  // NO TAMANHO DE CELULAR, de proposito.
  //
  // A verificacao de "a pergunta nasceu na tela" nao morde em 1440x1000: num
  // monitor cabe tudo. O defeito que ela existe para pegar — o painel
  // nascendo no pixel 1191 de uma tela de 852 — so acontece no telefone, que
  // e onde a dona estava quando reclamou. Testar na janela larga e testar no
  // lugar onde o defeito nao mora.
  await p.setViewportSize({ width: 393, height: 852 });
  await p.waitForTimeout(400);

  const fotos = () => p.locator('li.group\\/foto, li[class*="group/foto"]').count();
  const antes = await fotos();
  if (antes < 2) problemas.push(`a grade de conferencia tem ${antes} foto(s); esperava varias`);

  const tirar = p.locator('li button[aria-label^="Tirar "]');
  if ((await tirar.count()) === 0) {
    problemas.push('a equipe nao tem como tirar uma foto da galeria');
  } else {
    // UM toque nao apaga: o primeiro MARCA a foto e abre o pop-up.
    //
    // A primeira versao perguntava dentro da miniatura ("tirar mesmo?") e a
    // dona respondeu: "agora fica esse tirar mesmo? e nao aparece
    // confirmacao". Pergunta sem sim nem nao nao e confirmacao — e por isso o
    // roteiro agora cobra as PALAVRAS da pergunta e os DOIS botoes, nao so
    // "existe um segundo clique".
    await tirar.first().click();
    await p.waitForTimeout(250);
    if ((await fotos()) !== antes) {
      problemas.push('um toque so ja apagou a foto — nao houve confirmacao');
    }
    // O POP-UP: existe, diz o que vai acontecer, e tem as duas respostas.
    //
    // A dona pediu assim depois de duas tentativas minhas dentro da pagina
    // ("tirar mesmo?" dentro da miniatura, e um painel embaixo da grade que
    // no telefone nascia no pixel 1191 de uma tela de 852). Entao o roteiro
    // cobra que e um DIALOGO de verdade, e nao so que ha um segundo clique
    // em algum lugar.
    const popup = p.getByRole('dialog');
    if ((await popup.count()) === 0) {
      problemas.push('tocar no x nao abriu pop-up de confirmacao');
    } else {
      const semAcento = (await popup.innerText())
        .toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      for (const palavra of ['tirar', 'nao tem desfazer', 'cancelar']) {
        if (!semAcento.includes(palavra)) problemas.push(`o pop-up nao diz "${palavra}"`);
      }
      // NO MEIO DA TELA, e nao abaixo da dobra. Esta e a verificacao que o
      // painel antigo nao passava no telefone.
      const cx = await popup.boundingBox();
      const janela = p.viewportSize();
      if (!cx || !janela || cx.y < 0 || cx.y + cx.height > janela.height) {
        problemas.push(
          `o pop-up nasceu fora da tela (y=${cx ? Math.round(cx.y) : '?'}, `
          + `janela=${janela ? janela.height : '?'})`);
      }
      // O foco NAO comeca no botao que apaga: um Enter distraido nao pode
      // apagar foto de ninguem.
      const focado = await p.evaluate(() => document.activeElement?.textContent?.trim() ?? '');
      if (/tirar da galeria/i.test(focado)) {
        problemas.push('o pop-up abre com o foco no botao de apagar');
      }
      // Esc cancela, e cancelar nao apaga nada.
      await p.keyboard.press('Escape');
      await p.waitForTimeout(400);
      if ((await p.getByRole('dialog').count()) !== 0) {
        // Nao reabro: com o pop-up aberto por cima, o clique seguinte morreria
        // num TimeoutError e a mensagem util nunca seria impressa.
        problemas.push('Esc nao fecha o pop-up');
      } else {
        if ((await fotos()) !== antes) problemas.push('cancelar pelo Esc apagou a foto');
        await tirar.first().click();
        await p.waitForTimeout(400);
      }
    }

    // Sem o `if`, a sabotagem que apaga num toque so morria aqui com um
    // TimeoutError do Playwright — vermelho, mas sem dizer o que aconteceu.
    // Roteiro que falha sem explicar custa uma investigacao a cada vez.
    const confirmar = p.getByRole('dialog').getByRole('button', { name: 'Tirar da galeria' });
    if ((await confirmar.count()) === 0) {
      problemas.push('o botao nao pediu confirmacao depois do primeiro toque');
    } else {
      await confirmar.first().click();
      await p.waitForTimeout(900);
      const depois = await fotos();
      if (depois !== antes - 1) {
        problemas.push(`depois de tirar, a grade tem ${depois} foto(s); esperava ${antes - 1}`);
      }
      const aviso = await limpo();
      if (!aviso.includes('saiu da galeria')) {
        problemas.push('tirar a foto nao avisou nada na tela');
      }
    }
  }

  await p.setViewportSize({ width: 1440, height: 1000 });
  await p.waitForTimeout(400);
}

// cria o link
await p.getByRole('button', { name: /Criar (outro )?link/ }).click();
await p.waitForTimeout(400);
const comLink = await limpo();
if (!comLink.includes('/g/')) problemas.push('o endereco do cliente nao apareceu');
// O link encolheu na 0057: era 64 caracteres de hexadecimal, agora e o nome da
// galeria mais 16 de segredo. No modo exemplo o token e fixo, entao o que se
// cobra aqui e que o endereco nao volte a ser uma parede de hex.
if (/\/g\/[0-9a-f]{64}\b/.test(comLink)) problemas.push('o link voltou a ser 64 caracteres de hex');
await p.screenshot({ path: `${SAIDA}/20-galeria-link.png`, fullPage: true });

// --- o menu "⋯" da colecao, como na referencia do Pixieset
// O menu existe para as acoes da entrega ficarem num lugar so, em vez de
// espalhadas pelo cartao. Com link criado, ele tem copiar e visualizar.
const menu = p.getByRole('button', { name: 'Ações desta coleção' }).first();
if (!(await menu.count())) problemas.push('o cartao da colecao nao tem o menu de acoes');
await menu.click();
await p.waitForTimeout(300);
for (const esperado of ['Copiar link do cliente', 'Visualizar como cliente', 'Mover para a lixeira']) {
  if (!(await p.getByRole('menuitem', { name: esperado }).count())) {
    problemas.push(`o menu da colecao nao oferece "${esperado}"`);
  }
}
// Raquel e 'operacao': move para a lixeira, mas nao apaga. O portao de verdade
// e o `usuario_admin()` no banco; isto cobra que a tela nao OFEREÇA o que seria
// recusado — botao que so falha ensina a pessoa a desconfiar da tela.
if (await p.getByRole('menuitem', { name: /Apagar de vez/ }).count()) {
  problemas.push('quem nao e direcao esta vendo o apagar no menu');
}
// Esc fecha: menu que so fecha clicando de novo fica aberto por engano.
await p.keyboard.press('Escape');
await p.waitForTimeout(250);
if (await p.getByRole('menu').count()) problemas.push('Esc nao fechou o menu da colecao');

// --- a lixeira (0058)
await p.getByRole('button', { name: 'Ações desta coleção' }).first().click();
await p.waitForTimeout(250);
await p.getByRole('menuitem', { name: 'Mover para a lixeira' }).click();
await p.waitForTimeout(800);

// Saiu da aba "Coleções": a entrega fora do ar nao fica junto com as que estao
// no ar, senao a equipe manda link de galeria arquivada.
if ((await limpo()).includes('captação na fábrica')) {
  problemas.push('a galeria na lixeira continua aparecendo entre as colecoes');
}
if (!(await p.getByRole('button', { name: /Lixeira/ }).count())) {
  problemas.push('a aba da lixeira nao apareceu');
}
await p.getByRole('button', { name: /Lixeira/ }).first().click();
await p.waitForTimeout(600);
const naLixeira = await limpo();
if (!naLixeira.includes('captação na fábrica')) problemas.push('a galeria nao esta na lixeira');
if (!naLixeira.includes('na lixeira')) problemas.push('a lixeira nao marca a galeria');

await p.getByRole('button', { name: 'Ações desta coleção' }).first().click();
await p.waitForTimeout(250);
if (!(await p.getByRole('menuitem', { name: 'Restaurar' }).count())) {
  problemas.push('nao da para restaurar o que foi para a lixeira');
}
await p.getByRole('menuitem', { name: 'Restaurar' }).click();
await p.waitForTimeout(800);
await p.getByRole('button', { name: /Coleções/ }).first().click();
await p.waitForTimeout(500);
if (!(await limpo()).includes('captação na fábrica')) {
  problemas.push('restaurar nao devolveu a galeria para as colecoes');
}
await ctx.close();

// --- e a direcao, que apaga, mas tem de digitar o nome
const ctxD = await b.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: 'dark' });
const d = await ctxD.newPage();
d.on('pageerror', (e) => problemas.push('erro(direcao): ' + e.message));
await d.goto('http://localhost:4178/', { waitUntil: 'networkidle' });
await d.fill('input[type="email"]', 'layana@astartstudio.com.br');
await d.fill('input[type="password"]', 'x');
await d.click('button[type="submit"]');
await d.waitForLoadState('networkidle');
await d.getByRole('link', { name: 'Clientes', exact: true }).click();
await d.locator('.font-bold:has-text("Chopp do Barbudo"):visible').first().click();
await d.waitForTimeout(300);
await d.getByRole('link', { name: 'Galeria' }).first().click();
await d.waitForLoadState('networkidle');
await d.getByRole('button', { name: /Captação na fábrica/ }).first().click();
await d.waitForTimeout(500);

if (!(await d.getByRole('button', { name: /Apagar de vez/ }).count())) {
  problemas.push('a direcao nao ve o botao de apagar');
}
await d.getByRole('button', { name: /Apagar de vez/ }).first().click();
await d.waitForTimeout(400);
// Apagar a captacao de um cliente nao tem desfazer. O botao so libera depois
// do nome digitado — confirmacao de um clique e a diferenca entre engano e
// catastrofe.
const confirmar = d.getByRole('button', { name: /Apagar de vez/ }).last();
if (!(await confirmar.isDisabled())) {
  problemas.push('apagar liberou antes de digitar o nome da galeria');
}
await d.getByLabel('Digite o nome da galeria para confirmar').fill('nome errado');
await d.waitForTimeout(250);
if (!(await confirmar.isDisabled())) problemas.push('apagar liberou com o nome errado');
await ctxD.close();

// --- o link, sem conta nenhuma
// `acceptDownloads` explicito: e o padrao hoje, mas a verificacao de baixar
// depende dele, e dependencia de padrao e dependencia que muda de versao.
const ctx2 = await b.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: 'dark', deviceScaleFactor: 2, acceptDownloads: true });
const q = await ctx2.newPage();
q.on('pageerror', (e) => problemas.push('erro(link): ' + e.message));
await q.goto('http://localhost:4178/g/exemplo-gal-1', { waitUntil: 'networkidle' });
await q.waitForTimeout(600);
const albumTxt = (await q.locator('body').innerText()).toLowerCase();
if (albumTxt.includes('entrar')) problemas.push('o link pediu login');
for (const esperado of ['captação na fábrica', 'baixar tudo em alta', '7 fotos']) {
  if (!albumTxt.includes(esperado)) problemas.push(`o album nao mostra "${esperado}"`);
}
if (problemas.length) { console.log('PROBLEMAS:\n' + problemas.join('\n')); process.exit(1); }

// A grade e <figure>, nao mais `li.bloco`: o cartao branco com barra de
// "0 MB · BAIXAR" embaixo de cada foto saiu na 0057. Este seletor ja estava
// velho quando quebrou — e um roteiro que aponta para marcacao que nao existe
// mais nao testa nada.
if ((await q.locator('figure img').count()) < 6) problemas.push('o album nao carregou as fotos');

// AS SEÇÕES NO LINK (0094): e para isto que a dona pediu — a cliente abre o
// aniversario e ve "Festa", "Buffet", "Decoração", cada uma com as suas
// fotos, e um toque leva ate la. Aqui o exemplo e a padaria: "Produção",
// "Making of" e as soltas em "Outras fotos".
{
  const nav = q.getByRole('navigation', { name: 'Seções da galeria' });
  if ((await nav.count()) === 0) {
    problemas.push('o album nao tem a navegacao por secoes');
  } else {
    for (const nome of ['Produção', 'Making of', 'Outras fotos']) {
      if ((await nav.getByRole('button', { name: nome }).count()) === 0) {
        problemas.push(`a navegacao por secoes nao tem "${nome}"`);
      }
    }
  }
  const titulos = (await q.locator('h2').allInnerTexts()).map((t) => t.toLowerCase().replace(/\s+/g, ' '));
  if (!titulos.some((t) => /produção · 4 fotos/.test(t))) {
    problemas.push(`o album nao tem o titulo "Produção · 4 fotos"; os h2 sao: ${titulos.join(' | ') || '(nenhum)'}`);
  }
  if (!titulos.some((t) => /outras fotos · 3 fotos/.test(t))) {
    problemas.push('as fotos soltas nao aparecem em "Outras fotos" no fim');
  }
  if (!albumTxt.includes('2 seções')) problemas.push('o cabecalho da entrega nao conta as secoes');

  // Tocar na secao ROLA ate ela, e o titulo nao fica escondido sob a barra
  // fixa — medido em pixels, nao olhado.
  if ((await nav.count()) > 0) {
    await nav.getByRole('button', { name: 'Outras fotos' }).click();
    await q.waitForTimeout(800);
    const m = await q.evaluate(() => ({
      y: window.scrollY,
      topo: document.getElementById('secao-outras')?.getBoundingClientRect().top ?? -1,
    }));
    if (m.y < 100) problemas.push(`tocar na secao nao rolou a pagina (scrollY=${m.y})`);
    if (m.topo < 40) problemas.push(`o titulo da secao ficou sob a barra fixa (top=${Math.round(m.topo)}px)`);
    await q.evaluate(() => window.scrollTo(0, 0));
    await q.waitForTimeout(300);
  }
}

// A capa: uma imagem grande ANTES da primeira foto da grade. Sem ela a entrega
// abre numa parede branca, que foi a queixa que originou tudo isto.
if ((await q.locator('header img').count()) < 1) problemas.push('o album abriu sem capa');

// A CAPA COMECA NO TOPO DA PAGINA.
//
// A dona, olhando a entrega da Dona Zilda: "a capa como ta com esse espaco em
// branco". Era a barra da logo, 74px de altura, empurrando a foto para baixo —
// no tema claro, uma faixa branca em cima da capa. Agora a logo FLUTUA sobre a
// foto e a capa comeca no pixel zero.
//
// Medido em pixels, e nao olhado: foi um `getBoundingClientRect` que me disse
// que a barra tinha 74px, depois de eu ter passado a vista pela tela sem ver
// problema nenhum.
{
  const m = await q.evaluate(() => {
    const capa = document.querySelector('main header');
    // A logo sao DUAS imagens, clara e escura, e o CSS esconde uma. Pego a
    // que esta de fato na tela, o que de quebra cobra que sobre a foto
    // aparece a clara — a escura sumiria num retrato escuro.
    const logo = [...document.querySelectorAll('img[alt="Astart Studio"]')]
      .find((e) => e.getBoundingClientRect().height > 0);
    const r = (e) => (e ? Math.round(e.getBoundingClientRect().top) : null);
    return { capa: r(capa), logo: r(logo) };
  });
  if (m.capa !== 0) {
    problemas.push(`a capa comeca em ${m.capa}px e nao no topo — voltou a faixa branca`);
  }
  if (m.logo === null) problemas.push('a logo sumiu da galeria do cliente');
  else if (m.logo > 60) problemas.push(`a logo esta em ${m.logo}px: nao esta sobre a capa`);
}

// E NO TEMA CLARO, que e o que ela usa.
//
// Esta pagina inteira e testada no escuro (o `colorScheme: 'dark'` la em
// cima), e a regra que forca a logo clara sobre a foto SO vale no claro — no
// escuro a logo clara ja e a padrao. Sabotei a regra e o roteiro passou:
// verde porque eu testei no tema que eu escolhi, nao no dela.
//
// A mesma licao do arrastar que estava morto no Safari dela, verde no
// Chromium aqui.
{
  const ctxClaro = await b.newContext({
    viewport: { width: 1440, height: 1000 }, colorScheme: 'light',
  });
  const cl = await ctxClaro.newPage();
  cl.on('pageerror', (e) => problemas.push('erro(claro): ' + e.message));
  await cl.goto('http://localhost:4178/g/exemplo-gal-1', { waitUntil: 'networkidle' });
  await cl.waitForTimeout(700);
  const m = await cl.evaluate(() => {
    const capa = document.querySelector('main header');
    const visivel = [...document.querySelectorAll('img[alt="Astart Studio"]')]
      .find((e) => e.getBoundingClientRect().height > 0);
    return {
      capa: capa ? Math.round(capa.getBoundingClientRect().top) : null,
      classe: visivel ? visivel.className : null,
    };
  });
  if (m.capa !== 0) {
    problemas.push(`no tema claro a capa comeca em ${m.capa}px: faixa branca em cima`);
  }
  // Sobre a foto tem de ser a clara. A de tinta sumiria num retrato escuro, e
  // no tema claro e ela que o CSS mostraria se ninguem mandasse o contrario.
  if (m.classe !== 'marca-papel') {
    problemas.push(`no tema claro a logo sobre a capa e "${m.classe}", nao a clara`);
  }
  await cl.screenshot({ path: `${SAIDA}/26-galeria-capa-clara.png` });
  await ctxClaro.close();
}

// O peso saia "0 MB" em toda foto de menos de meio mega, com 185 delas na tela
// do cliente. `Math.round(0,5)` e 0.
if (/\b0 MB\b/.test(await q.locator('body').innerText())) {
  problemas.push('ainda tem foto marcada como "0 MB"');
}

// O "baixar" BAIXA? Era o ultimo passo quebrado da entrega: a cliente abria o
// link, via as fotos, clicava em baixar e a foto ABRIA numa aba.
//
// LIMITE HONESTO: em modo exemplo a foto e da MESMA origem
// (`/exemplo/foto-1.jpg`), e para a mesma origem o atributo `download` do link
// funciona — entao esta verificacao passa com o defeito de producao presente.
// Removi o `paraBaixar` e ela continuou verde. O que ela pega e outra coisa,
// que tambem ja aconteceu: o clique que nao dispara nada, porque a URL veio
// nula ou a chamada estourou.
//
// Quem pega o defeito de origem cruzada e `enderecos.mjs`, que da a estas
// funcoes uma URL com a forma real do Storage e confere o endereco que sai.
{
  const alvo = q.locator('figure button', { hasText: /^baixar$/ }).first();
  await alvo.scrollIntoViewIfNeeded();
  await alvo.hover();
  try {
    const [baixa] = await Promise.all([
      q.waitForEvent('download', { timeout: 8000 }),
      alvo.click(),
    ]);
    if (!(await baixa.suggestedFilename())) problemas.push('o download veio sem nome de arquivo');
  } catch {
    problemas.push('clicar em "baixar" nao baixou nada');
  }
}

// Pelo LINK nao se troca capa: isso e da equipe. Se este botao vazar para o
// cliente, ele muda a capa da propria entrega.
await q.locator('button[aria-label^="Abrir"]').first().click();
await q.waitForTimeout(400);
if (await q.getByRole('button', { name: /capa/i }).count()) {
  problemas.push('o cliente ve o botao de trocar a capa');
}
// Nem de apagar. Hoje o controle de tirar foto so existe na grade de
// conferencia da equipe, entao esta linha nao morde nada AGORA — ela esta aqui
// para o dia em que alguem puser o botao tambem nesta tela. A trava que morde
// hoje e a do banco (teste 52: o cliente leva recusa) e o `equipe &&` da grade.
if (await q.getByRole('button', { name: /tirar .* da galeria/i }).count()) {
  problemas.push('o cliente ve o botao de tirar foto da galeria');
}

// A LUPA E A DA REFERENCIA?
//
// A dona gravou a tela do Pixieset e cobrou: clicar na foto abre a foto MAIOR,
// com tres icones discretos em cima — favoritar, baixar, compartilhar — e o
// nome do arquivo embaixo. O que havia era uma barra com "Baixar em alta" em
// botao rosa e "3 de 185 · 450 KB · carregando em alta…" no canto: a tela
// mandando baixar antes de ela ter olhado a foto.
//
// Isto cobra a FORMA, que e o que ela pediu. Verificar so "a lupa abriu"
// deixaria eu trocar a tela inteira de novo sem ninguem notar.
{
  const lupa = q.getByRole('dialog');
  for (const rotulo of [/voltar/i, /escolher esta foto|tirar das escolhidas/i, /baixar esta foto/i, /compartilhar/i]) {
    if (!(await lupa.getByRole('button', { name: rotulo }).count())) {
      problemas.push(`a lupa esta sem o botao ${rotulo}`);
    }
  }
  // O nome do arquivo embaixo, que substituiu o contador e o peso.
  const rodape = (await lupa.locator('footer').innerText().catch(() => '')).trim();
  if (!/\.(jpg|jpeg|png|webp|mp4|mov)$/i.test(rodape)) {
    problemas.push(`a lupa nao mostra o nome do arquivo embaixo (achei "${rodape}")`);
  }
  // E o que SAIU tem de ficar fora: botao escrito de baixar e o contador.
  const dentro = await lupa.innerText();
  if (/baixar em alta/i.test(dentro)) problemas.push('a lupa voltou a ter "Baixar em alta" escrito');
  if (/\d+ de \d+/.test(dentro)) problemas.push('a lupa voltou a ter o contador "N de M"');

  // NO CELULAR, as setas somem e quem anda e o dedo. Na referencia nao ha seta
  // nenhuma sobre a foto: dois circulos translucidos em cima dela sao dois
  // furos na unica coisa que a cliente veio ver.
  await q.setViewportSize({ width: 393, height: 852 });
  await q.waitForTimeout(400);
  for (const seta of ['Anterior', 'Proxima', 'Próxima']) {
    const b = lupa.getByRole('button', { name: seta });
    if ((await b.count()) && (await b.first().isVisible())) {
      problemas.push(`a seta "${seta}" aparece na tela de celular`);
    }
  }
  // E no computador elas voltam: la nao ha dedo para arrastar.
  await q.setViewportSize({ width: 1440, height: 1000 });
  await q.waitForTimeout(400);
  if (!(await lupa.getByRole('button', { name: /pr.xima/i }).first().isVisible())) {
    problemas.push('a seta de avancar sumiu tambem no computador');
  }
}

await q.keyboard.press('Escape');
await q.waitForTimeout(250);

await q.screenshot({ path: `${SAIDA}/21-album-link.png`, fullPage: true });

// escolher uma foto
const antes = await q.locator('button[aria-pressed="true"]').count();
await q.locator('button[aria-label^="Escolher"]').first().click();
await q.waitForTimeout(300);
const depois = await q.locator('button[aria-pressed="true"]').count();
if (depois <= antes) problemas.push('marcar a escolhida nao funcionou');

// abrir a lupa e andar com o teclado
await q.locator('button[aria-label^="Abrir"]').first().click();
await q.waitForTimeout(400);
if (!(await q.getByRole('dialog').isVisible())) problemas.push('a lupa nao abriu');

// A FOTO CABE NA TELA?
//
// A verificacao que faltava, e que teria poupado quatro rodadas. `max-h-full` e
// `max-height:100%`, que exige pai com altura DEFINIDA — dentro do flex da lupa
// ele nao tem, entao o navegador ignora o limite e desenha a foto no tamanho
// natural. Medido na galeria da cliente: natural 1365x2048, caixa 1365x2048,
// janela 1440x900. O que ela via era um pedaco escuro do meio da foto, e
// chamou de "tela preta" — com razao.
//
// "A lupa abriu" passava com o defeito. "A foto cabe" nao passa.
{
  // JANELA PEQUENA de propósito. A primeira versao desta verificacao rodava na
  // janela de 1440x1000 e PASSOU com o defeito presente: a foto de exemplo tem
  // 520x347 e cabia de qualquer jeito, com ou sem limite. Verificacao que so
  // acusa com foto grande nao acusa nunca em modo exemplo.
  //
  // LARGA E BAIXA, e isso e o ponto fino. Com janela estreita a foto encolhe
  // pela LARGURA — "max-width: 100%" resolve normalmente — e cabe mesmo com o
  // defeito presente. O que NAO resolve e "max-height: 100%". A janela precisa ser
  // mais larga que a foto (520px) e mais baixa que ela (347px): assim so a
  // altura pode limitar, e se ela nao limitar, transborda.
  //
  // Minha primeira tentativa usou 420x320 e passou com o defeito presente.
  await q.setViewportSize({ width: 900, height: 240 });
  await q.waitForTimeout(400);

  const alvo = q.locator('div[role="dialog"] img').first();
  if (!(await alvo.count())) {
    problemas.push('a lupa abriu sem imagem');
  } else {
    const m = await alvo.evaluate((e) => {
      const r = e.getBoundingClientRect();
      return {
        l: Math.round(r.width), a: Math.round(r.height),
        topo: Math.round(r.top), base: Math.round(r.bottom),
        jl: innerWidth, ja: innerHeight,
      };
    });
    // Uma folga de 2px para arredondamento de subpixel.
    if (m.a > m.ja + 2 || m.l > m.jl + 2) {
      problemas.push(
        `a foto da lupa nao cabe na tela: ${m.l}x${m.a} numa janela de ${m.jl}x${m.ja}`,
      );
    }
    if (m.a === 0 || m.l === 0) problemas.push('a foto da lupa tem tamanho zero');

    // E ESTA NA TELA? Do tamanho certo e fora da tela da no mesmo: fundo
    // escuro e nenhuma foto.
    //
    // Foi o que aconteceu, e esta verificacao estava medindo so o tamanho:
    // a lupa pedia `inset: 0`, mas a animacao `.entra` deixava uma matriz
    // identidade no `<main>`, que cria bloco de contencao e anula o
    // `position: fixed`. A lupa recebia 9093px de altura — a galeria inteira —
    // e centrava a foto a 4341px do topo. Tamanho perfeito, invisivel.
    //
    // A dona relatou "tela preta" quatro vezes. Nas tres primeiras eu tratei
    // como problema de tamanho, porque era so isso que eu media.
    // INTEIRA dentro da janela, nao "um pedaco aparece". A primeira versao
    // desta verificacao exigia so que nao estivesse toda fora, e PASSOU com o
    // defeito presente: a foto caia em topo 149 / base 277 numa janela de 240,
    // ou seja 37px cortados, e isso contava como visivel. A lupa promete a
    // foto inteira; e isso que tem de ser cobrado.
    if (m.topo < -2 || m.base > m.ja + 2) {
      problemas.push(
        `a foto da lupa nao esta inteira na tela: topo ${m.topo}px, base ${m.base}px, janela de ${m.ja}px`,
      );
    }
  }
  await q.setViewportSize({ width: 1440, height: 1000 });
  await q.waitForTimeout(300);
}
await q.keyboard.press('ArrowRight');
await q.waitForTimeout(250);
await q.screenshot({ path: `${SAIDA}/22-album-lupa.png`, fullPage: false });
await q.keyboard.press('Escape');
await q.waitForTimeout(250);
if (await q.getByRole('dialog').count()) problemas.push('Esc nao fechou a lupa');
await ctx2.close();

// --- o cliente logado, pelo portal
const ctx3 = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', deviceScaleFactor: 2 });
const m = await ctx3.newPage();
m.on('pageerror', (e) => problemas.push('erro(portal): ' + e.message));
await m.goto('http://localhost:4178/', { waitUntil: 'networkidle' });
await m.fill('input[type="email"]', 'ana@choppdobarbudo.com.br');
await m.fill('input[type="password"]', 'x');
await m.click('button[type="submit"]');
await m.waitForLoadState('networkidle');
await m.getByRole('link', { name: 'Galeria' }).first().click();
await m.waitForTimeout(500);
await m.screenshot({ path: `${SAIDA}/23-celular-galeria.png`, fullPage: true });
await ctx3.close();

await b.close();
if (problemas.length) { console.log('PROBLEMAS:\n' + problemas.join('\n')); process.exit(1); }
console.log('galeria: tudo o que foi checado passou');
