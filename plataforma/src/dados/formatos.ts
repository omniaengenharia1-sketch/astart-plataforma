/**
 * A regra de formato, do lado da tela. UMA cópia, não quatro.
 *
 * Esta é a quarta cópia da mesma regra neste projeto, e as outras três já
 * existiam:
 *
 *   `supabase/functions/_shared/meta/formatos.ts` — o adaptador, que decide o
 *   que vai para a Meta. É a fonte da verdade: a Meta aceita coisa que a gente
 *   não implementou.
 *
 *   `public.limites_de_midia` + `public.formatos_suportados` — o banco, que
 *   recusa na hora de anexar e na hora de criar.
 *
 *   e AQUI, a tela. Até hoje a tela tinha DUAS cópias escondidas, as duas
 *   erradas depois da 0056:
 *
 *     `PEDE.carrossel = 'de 2 a 10 fotos JPG ou vídeos'` — prometia vídeo em
 *     carrossel, que o banco recusa.
 *
 *     `LIMITES.carrossel = { aceita: 'os_dois' }` no modo exemplo — pior: o
 *     modo exemplo ACEITAVA o vídeo. É o modo em que os roteiros de navegador
 *     rodam, então nenhum roteiro podia pegar a mentira. Ambiente de teste mais
 *     generoso que a realidade testa só o caminho fácil — a mesma armadilha,
 *     pela quinta vez nesta semana.
 *
 * Então as duas foram apagadas e derivam daqui, e `scripts/provar-canais.mjs`
 * passou a comparar TRÊS listas em vez de duas: adaptador, tela e banco.
 * Divergir é erro de build.
 *
 * Mexer aqui sem mexer no adaptador e numa migration nova faz o prover falhar,
 * e é de propósito.
 */
import type { TipoPeca } from './tipos';

export type PlataformaSocial = 'instagram' | 'facebook';

/** O que cada arquivo pode ser. Espelha `limites_de_midia.natureza`. */
export type Natureza = 'imagem' | 'video' | 'imagem_ou_video';

export interface RegraDeFormato {
  /** O nome que a pessoa usa, não o do banco. */
  rotulo: string;
  /** Uma linha embaixo do chip, para quem nunca usou. */
  explica: string;
  minimo: number;
  maximo: number;
  natureza: Natureza;
}

/**
 * Os quatro formatos. `minimo`, `maximo` e `natureza` espelham
 * `public.limites_de_midia`; `rotulo` e `explica` são só da tela e o prover
 * ignora.
 */
export const FORMATOS: Record<TipoPeca, RegraDeFormato> = {
  imagem: {
    rotulo: 'Post',
    explica: 'uma foto no feed',
    minimo: 1,
    maximo: 1,
    natureza: 'imagem',
  },
  carrossel: {
    rotulo: 'Carrossel',
    explica: 'várias fotos no feed',
    minimo: 2,
    maximo: 10,
    // Só imagem, e não é limitação da Meta: o adaptador ainda não sabe fazer
    // filho de vídeo (0056). Enquanto não souber, a tela não promete.
    natureza: 'imagem',
  },
  reel: {
    rotulo: 'Reel',
    explica: 'um vídeo',
    minimo: 1,
    maximo: 1,
    natureza: 'video',
  },
  story: {
    rotulo: 'Story',
    explica: 'foto ou vídeo, 24h',
    minimo: 1,
    maximo: 1,
    natureza: 'imagem_ou_video',
  },
};

/** A ordem em que a agência pensa, e a mesma da `canais_do_cliente`. */
export const ORDEM_FORMATOS: TipoPeca[] = ['imagem', 'carrossel', 'reel', 'story'];

/**
 * Quais (rede × formato) saem de verdade. Espelha `public.formatos_suportados`,
 * linha por linha — inclusive o motivo, porque chip apagado sem motivo é a pior
 * tela possível: a pessoa não sabe se é defeito ou se falta recurso.
 */
// Desde a 0072 a Página publica FOTO. O que falta é vídeo, e o motivo é
// protocolo: reel e story da Página sobem por upload retomável de três fases,
// em outro servidor, que não é a chamada que o adaptador usa hoje.
const SO_FOTO_FACEBOOK =
  'O Facebook ainda publica só foto por aqui — vídeo da Página usa outro protocolo de envio. Já está na fila.';

export const CANAIS: {
  plataforma: PlataformaSocial;
  tipo: TipoPeca;
  publicavel: boolean;
  motivo: string | null;
}[] = [
  { plataforma: 'instagram', tipo: 'imagem', publicavel: true, motivo: null },
  { plataforma: 'instagram', tipo: 'carrossel', publicavel: true, motivo: null },
  { plataforma: 'instagram', tipo: 'reel', publicavel: true, motivo: null },
  { plataforma: 'instagram', tipo: 'story', publicavel: true, motivo: null },
  { plataforma: 'facebook', tipo: 'imagem', publicavel: true, motivo: null },
  { plataforma: 'facebook', tipo: 'carrossel', publicavel: true, motivo: null },
  { plataforma: 'facebook', tipo: 'reel', publicavel: false, motivo: SO_FOTO_FACEBOOK },
  { plataforma: 'facebook', tipo: 'story', publicavel: false, motivo: SO_FOTO_FACEBOOK },
];

/** Como se escreve o que o formato pede. Uma frase, não um número solto. */
// Dizia "fotos JPG" enquanto o seletor só aceitava JPG. Agora a plataforma
// converte no envio, então exigir JPG na frase mandaria a pessoa exportar de
// novo à toa — foi esse "JPG" que a dona leu no campo do carrossel.
const SUBSTANTIVO: Record<Natureza, { um: string; varios: string }> = {
  imagem: { um: 'foto', varios: 'fotos' },
  video: { um: 'vídeo', varios: 'vídeos' },
  imagem_ou_video: { um: 'foto ou vídeo', varios: 'fotos ou vídeos' },
};

/**
 * "1 foto JPG", "de 2 a 10 fotos JPG", "1 vídeo".
 *
 * Derivada, não escrita: era uma frase à mão que envelheceu sozinha quando a
 * 0056 estreitou o carrossel.
 */
export function pede(r: Pick<RegraDeFormato, 'minimo' | 'maximo' | 'natureza'>): string {
  const n = SUBSTANTIVO[r.natureza];
  if (r.minimo === r.maximo) return `${r.minimo} ${r.minimo === 1 ? n.um : n.varios}`;
  return `de ${r.minimo} a ${r.maximo} ${n.varios}`;
}

/**
 * O TETO DE TAMANHO DO VÍDEO — 300 MB, que é o limite da Meta para Reels.
 *
 * Entrou depois de um Reels que não subiu. Ela tentou às 21:17 com 128 MB,
 * esperou a barra inteira, levou "muito grande"; comprimiu para 60 MB, tentou
 * de novo às 21:19, mesma coisa. Duas subidas longas para duas recusas, e a
 * frase não dizia nem o tamanho do arquivo nem qual era o limite.
 *
 * O teto vem da documentação da Meta (IG User Media: Reels, 300 MB e 15 min),
 * e não de um número escolhido por nós: é o maior arquivo que ADIANTA subir.
 * Acima disso a Meta recusaria depois, na hora de publicar — e falhar na hora
 * de publicar é muito pior do que falhar na hora de anexar.
 *
 * Esta checagem é do NAVEGADOR de propósito. É a única que pode recusar sem
 * gastar a subida: o armazenamento só responde depois de receber o arquivo
 * inteiro, e num vídeo de 128 MB isso é minutos de espera para um "não".
 *
 * Fora de `FORMATOS` de propósito: o `provar-canais.mjs` compara aquele bloco
 * com o adaptador e com o banco, campo a campo, e tamanho em bytes não é uma
 * regra de formato da Meta — é o que o nosso armazenamento carrega.
 */
export const LIMITE_VIDEO_BYTES = 300 * 1024 * 1024;

/** "128,5 MB". Para a frase dizer o número que ela vê no Finder. */
export function emMB(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

/** Este arquivo é grande demais para adiantar subir? */
export function recusaPorTamanho(mime: string, bytes: number): string | null {
  if (!mime.startsWith('video/')) return null;
  if (bytes <= LIMITE_VIDEO_BYTES) return null;
  return (
    `Este vídeo tem ${emMB(bytes)}, e o limite da Meta para Reels é `
    + `${emMB(LIMITE_VIDEO_BYTES)}. Não adianta subir: ela recusaria na hora de `
    + 'publicar. Exporte em 1080p — quase sempre resolve sem perder qualidade visível.'
  );
}

/** Quantos arquivos cada tipo pede, em palavras. O banco cobra; a tela avisa. */
export const PEDE: Record<TipoPeca, string> = {
  imagem: pede(FORMATOS.imagem),
  carrossel: pede(FORMATOS.carrossel),
  reel: pede(FORMATOS.reel),
  story: pede(FORMATOS.story),
};

/**
 * Este arquivo serve para este formato?
 *
 * As mensagens são as mesmas da `registrar_midia_post` (0045, 0047, 0056) de
 * propósito: o modo exemplo tem de recusar com a frase que o banco recusaria,
 * senão o roteiro de navegador aprova um caminho que a produção reprova.
 */
export function recusaDoArquivo(tipo: TipoPeca, mime: string): string | null {
  const r = FORMATOS[tipo];
  const ehImagem = mime.startsWith('image/');
  const ehVideo = mime.startsWith('video/');

  // O carrossel primeiro, porque a recusa genérica não explicaria por que o
  // Instagram aceita e a plataforma não.
  if (tipo === 'carrossel' && ehVideo) {
    return (
      'Carrossel com video ainda nao sai por aqui — e limitacao nossa, nao da Meta. ' +
      'Cada video de um carrossel precisa terminar de processar antes de o carrossel ser ' +
      'montado, e o agendador ainda nao sabe esperar por isso. Ja esta na fila. ' +
      'Por enquanto: carrossel de fotos, ou um Reel para o video.'
    );
  }
  if (r.natureza === 'imagem' && !ehImagem) return `Peca de imagem aceita foto, nao ${mime}.`;
  if (r.natureza === 'video' && !ehVideo) return `Reel aceita video, nao ${mime}.`;
  if (r.natureza === 'imagem_ou_video' && !(ehImagem || ehVideo)) {
    return `Esta peca aceita foto ou video, nao ${mime}.`;
  }
  // A Meta publica imagem só em JPEG (0047, 0068).
  //
  // Esta regra NÃO afrouxou quando o envio passou a aceitar PNG: ela é a
  // última linha antes da conta do cliente, e a Meta continua aceitando só
  // JPEG. O que mudou é quem chega aqui — o arquivo já vem convertido
  // (`paraJpegDaMeta`), então esta recusa agora significa "a conversão não
  // rodou", e a frase diz isso em vez de mandar exportar de novo.
  if (ehImagem && mime !== 'image/jpeg' && mime !== 'image/jpg') {
    return (
      `A Meta publica imagem so em JPEG, e este arquivo e ${mime}. ` +
      'A plataforma converte sozinha no envio — PNG e afins viram JPG com fundo ' +
      'branco. Este chegou sem passar por essa conversao: anexe pela tela da peca.'
    );
  }
  return null;
}
