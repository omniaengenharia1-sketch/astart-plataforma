// O teto de tamanho do vídeo, conferido sem navegador.
//
// POR QUE ESTE ARQUIVO EXISTE
//
// Um Reels não subiu. Ela tentou com 128 MB, esperou a barra inteira, levou
// "muito grande"; comprimiu para 60 MB, tentou de novo, mesma coisa. O log do
// armazenamento mostrou os dois 413. A frase que chegou na tela não dizia o
// tamanho do arquivo, nem o limite, nem de quem era o limite — e a conclusão
// natural dela foi que o vídeo estava fora do padrão do Instagram. Não estava:
// a Meta aceita 300 MB em Reels, e o teto era do nosso projeto.
//
// POR QUE AQUI, E NÃO NUM ROTEIRO DE NAVEGADOR
//
// A recusa depende do TAMANHO do arquivo, e um roteiro teria de empurrar 300 MB
// pelo canal do Playwright para exercitá-la — minutos de teste, e frágil. A
// regra é uma função pura: `node --experimental-strip-types` importa o módulo
// da tela direto e cobra cada caso em milissegundos.
//
// O que se cobra aqui é o que falhou de verdade: que a frase diga O TAMANHO e
// O LIMITE. Uma recusa que não diz o número manda a pessoa adivinhar, e ela
// adivinhou errado — comprimiu para 60 MB, que também não passava.
import {
  emMB, LIMITE_VIDEO_BYTES, recusaPorTamanho,
} from './src/dados/formatos.ts';

const problemas = [];
const MB = 1024 * 1024;

function conferir(ok, oque) {
  if (!ok) problemas.push(oque);
}

// --- o limite é o da Meta, não um número escolhido por nós
conferir(
  LIMITE_VIDEO_BYTES === 300 * MB,
  `o limite deixou de ser os 300 MB da Meta (esta ${LIMITE_VIDEO_BYTES} bytes)`,
);

// --- os dois arquivos reais de 01/12
{
  const osDoisDeOntem = [
    ['o de 128 MB', 134765597],
    ['o de 60 MB comprimido', 63145663],
  ];
  for (const [qual, bytes] of osDoisDeOntem) {
    // AMBOS cabem na Meta. Nenhum dos dois pode ser recusado por esta regra —
    // se fosse, a tela estaria repetindo o erro de culpar o arquivo.
    conferir(
      recusaPorTamanho('video/mp4', bytes) === null,
      `${qual} foi recusado por esta regra, e ele cabe na Meta — a tela voltaria `
      + 'a dizer que o problema e o video quando o problema e o teto do projeto',
    );
  }
}

// --- acima de 300 MB a recusa sai, e sai COM OS NUMEROS
{
  const bytes = 301 * MB;
  const frase = recusaPorTamanho('video/mp4', bytes);
  conferir(frase !== null, 'video acima de 300 MB passou sem recusa');
  if (frase) {
    conferir(frase.includes('301,0 MB'), `a frase nao diz o tamanho do arquivo: "${frase}"`);
    conferir(frase.includes('300,0 MB'), `a frase nao diz qual e o limite: "${frase}"`);
    // "Nao adianta subir" e o ponto: economiza a espera de uma subida longa.
    conferir(
      /n[ãa]o adianta subir/i.test(frase),
      `a frase nao avisa que a subida seria perdida: "${frase}"`,
    );
  }
}

// --- na borda exata, passa
conferir(
  recusaPorTamanho('video/mp4', 300 * MB) === null,
  'um video de exatamente 300 MB foi recusado — a borda esta um byte errada',
);
conferir(
  recusaPorTamanho('video/mp4', 300 * MB + 1) !== null,
  'um video de 300 MB + 1 byte passou — a borda esta um byte errada',
);

// --- foto nao e assunto desta regra
conferir(
  recusaPorTamanho('image/jpeg', 900 * MB) === null,
  'a regra do video recusou uma foto — ela so fala de video',
);

// --- o formatador, que e quem faz a frase ser util
conferir(emMB(134765597) === '128,5 MB', `emMB errou o 128,5: ${emMB(134765597)}`);
conferir(emMB(63145663) === '60,2 MB', `emMB errou o 60,2: ${emMB(63145663)}`);
// Virgula, nao ponto: e o numero que ela le.
conferir(!emMB(134765597).includes('.'), 'emMB usou ponto decimal em vez de virgula');

if (problemas.length) {
  console.log('PROBLEMAS:\n' + problemas.join('\n'));
  process.exit(1);
}
console.log('limite-video: tudo o que foi checado passou');
