// =============================================================================
// galeria — a porta do link sem conta.
//
// O cliente de fotos recebe um endereço e abre a galeria. Ele não tem conta,
// não vai criar uma, e o bucket é privado. Então esta função é a única que
// pode: ela troca o token por dados, e caminho por URL assinada de vida curta.
//
// O que ela NÃO faz, de propósito: servir arquivo. O download aponta direto
// para o storage por URL assinada. Passar 1,2 GB de vídeo pelo corpo de uma
// Edge Function é a forma mais cara e mais frágil de entregar um arquivo que
// já está num CDN.
//
// A validação do token mora no banco (`galeria_por_token`), não aqui: é lá que
// está o hash, e é lá que `revogado_em` é conferido. Esta função só carrega o
// token até lá.
// =============================================================================

import { cabecalhosCors, origemPermitida, preflight } from '../_shared/cors.ts';
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';

import { ehDrive, urlDrive, urlDriveLink, uuid } from '../_shared/galeria-drive-runtime.ts';

const BALDE = 'galerias';
/** Miniatura dura pouco: a página recarrega e pede de novo sem dor. */
const SEGUNDOS_MINIATURA = 60 * 60;
/** O original dura o bastante para um download grande terminar. */
const SEGUNDOS_ORIGINAL = 60 * 60 * 6;
/** Olhar uma foto na lupa: minutos, nao horas. Nao e para guardar o endereco. */
const SEGUNDOS_VER = 60 * 15;

interface ItemBruto {
  id: string;
  tipo: 'foto' | 'video';
  nome: string;
  caminho: string;
  miniatura: string | null;
  poster: string | null;
  largura: number | null;
  altura: number | null;
  duracao: number | null;
  bytes: number | null;
}

interface GaleriaBruta {
  galeriaId: string;
  titulo: string;
  recado: string | null;
  permiteDownload: boolean;
  /** CAMINHO da miniatura escolhida como capa (0057). Quem assina e aqui. */
  capa: string | null;
  capaItemId: string | null;
  cliente: string | null;
  quando: string | null;
  itens: ItemBruto[];
  favoritos: string[];
}

const CABECALHOS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
};

// A origem chega por requisicao, entao os cabecalhos tambem. Guardar numa
// constante de modulo daria a resposta de uma origem para outra.
function cabecalhos(req: Request): Record<string, string> {
  return { ...CABECALHOS, ...cabecalhosCors(origemPermitida(req)) };
}

function erro(req: Request, mensagem: string, status: number): Response {
  return new Response(JSON.stringify({ erro: mensagem }), { status, headers: cabecalhos(req) });
}

function exigir(nome: string): string {
  const v = Deno.env.get(nome);
  if (!v) throw new Error(`Variavel de ambiente ${nome} nao configurada.`);
  return v;
}

/** Assina vários caminhos de uma vez; os que falharem voltam nulos. */
async function assinar(
  sb: SupabaseClient,
  caminhos: string[],
  segundos: number,
): Promise<Map<string, string>> {
  const mapa = new Map<string, string>();
  const limpos = [...new Set(caminhos.filter((c): c is string => !!c))];
  if (limpos.length === 0) return mapa;

  const { data, error } = await sb.storage.from(BALDE).createSignedUrls(limpos, segundos);
  if (error) return mapa;
  for (const linha of data ?? []) {
    if (linha.signedUrl && linha.path) mapa.set(linha.path, linha.signedUrl);
  }
  return mapa;
}

Deno.serve(async (req: Request): Promise<Response> => {
  // O preflight vem ANTES de tudo: o navegador pergunta se pode, e sem
  // resposta ele nem manda o pedido de verdade.
  const voo = preflight(req);
  if (voo) return voo;

  if (req.method !== 'POST') return erro(req, 'Use POST.', 405);

  let pedido: { token?: string; acao?: string; item?: string; quem?: string; ligado?: boolean; medida?: unknown };
  try {
    pedido = await req.json();
  } catch {
    return erro(req, 'Corpo invalido: esperava JSON.', 400);
  }

  const token = (pedido.token ?? '').trim();
  // 16, nao 32. O piso antigo era do token de 64 caracteres em hex; a 0057
  // trocou a forma para `nome-da-galeria-<16 de segredo>`, e uma galeria de
  // nome curto ("Teste") gera um token de 22 — que esta porta recusaria com
  // 404 antes de chegar ao banco, sem nenhuma pista do motivo.
  //
  // O piso existe para nao gastar um sha256 com lixo, nao para proteger: o que
  // protege sao os 96 bits de segredo. O banco usa o mesmo numero
  // (`galeria_por_token`, 0057) — dois pisos diferentes para a mesma porta e
  // como se perde link legitimo.
  if (token.length < 16) return erro(req, 'Link invalido.', 404);

  const sb = createClient(exigir('SUPABASE_URL'), exigir('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false },
  });

  // Toda ação começa resolvendo o token. Se ele não abre nada, a resposta é a
  // mesma para link revogado, token errado e galeria arquivada: 404. Dizer
  // "esta galeria existe, mas foi revogada" já é contar demais.
  const { data, error } = await sb.rpc('galeria_por_token', { p_token: token });
  if (error) return erro(req, 'Nao consegui abrir a galeria.', 500);
  const galeria = data as GaleriaBruta | null;
  if (!galeria) return erro(req, 'Este link nao abre nenhuma galeria.', 404);

  const acao = pedido.acao ?? 'abrir';

  if (acao === 'favorito') {
    if (!pedido.item) return erro(req, 'Faltou dizer qual item.', 400);
    const { error: e } = await sb.rpc('favoritar_por_token', {
      p_token: token,
      p_item: pedido.item,
      p_quem: pedido.quem ?? 'cliente',
      p_ligado: pedido.ligado !== false,
    });
    if (e) return erro(req, e.message, 400);
    return new Response(JSON.stringify({ ok: true }), { headers: cabecalhos(req) });
  }

  // Para imagens privadas, a transformação deve fazer parte da assinatura.
  // Apenas a foto aberta é tratada; a grade e as URLs de download não mudam.
  if (acao === 'previa') {
    if (!pedido.item) return erro(req, 'Faltou dizer qual item.', 400);
    const alvo = galeria.itens.find((i) => i.id === pedido.item && i.tipo === 'foto');
    if (!alvo) return erro(req, 'Item nao encontrado.', 404);
    const solicitada = pedido.medida;
    if (typeof solicitada !== 'number' || !Number.isInteger(solicitada) || solicitada < 1 || solicitada > 2400) {
      return erro(req, 'Tamanho de previa invalido.', 400);
    }
    const retrato = (alvo.altura ?? 0) > (alvo.largura ?? 0);
    const original = retrato ? alvo.altura : alvo.largura;
    const medida = Math.max(1, original ? Math.min(original, solicitada) : solicitada);
    const transform = { width: medida, height: medida, resize: 'contain' as const, quality: medida >= 1600 ? 94 : 92 };
    const doDrive = ehDrive(alvo.caminho);
    const caminho = doDrive ? alvo.poster : alvo.caminho;
    const assinatura = caminho
      ? await sb.storage.from(BALDE).createSignedUrl(caminho, SEGUNDOS_VER, doDrive ? undefined : { transform })
      : null;
    return new Response(JSON.stringify({ id: alvo.id, url: assinatura?.data?.signedUrl ?? null, derivadaDrive: doDrive }),
      { headers: cabecalhos(req) });
  }

  // acao = ver: o original de UM item, assinado para olhar.
  //
  // Existe porque a lupa mostrava a MINIATURA esticada. A miniatura tem 640px
  // de lado; numa tela de 1440 ela aparecia no tamanho original, pequena no
  // meio de um fundo preto — a dona mandou a captura, e parecia tela preta.
  //
  // Nao da para reaproveitar a acao `baixar`: ela registra o download, e a
  // agencia usa esse registro para saber se o cliente ja pegou as fotos. Abrir
  // uma foto para olhar nao e pegar as fotos; contar assim apagaria a unica
  // informacao que a tela da sobre isso.
  //
  // Validade curta e UM item por vez, de proposito: assinar os 185 originais
  // de uma galeria para mostrar um na tela seria entregar a galeria inteira
  // por engano, a cada abertura.
  if (acao === 'ver') {
    if (!pedido.item) return erro(req, 'Faltou dizer qual item.', 400);
    const alvo = galeria.itens.find((i) => i.id === pedido.item);
    if (!alvo) return erro(req, 'Item nao encontrado.', 404);

    let url: string | null;
    try {
      url = ehDrive(alvo.caminho)
        ? await urlDriveLink(sb, token, galeria.galeriaId, alvo.id, false)
        : (await assinar(sb, [alvo.caminho], SEGUNDOS_VER)).get(alvo.caminho) ?? null;
    } catch {
      return erro(req, 'Original indisponível no momento.', 502);
    }
    return new Response(
      JSON.stringify({ id: alvo.id, url }),
      { headers: cabecalhos(req) },
    );
  }

  if (acao === 'baixar') {
    if (!galeria.permiteDownload) return erro(req, 'Esta galeria esta sem download.', 403);

    const alvos = pedido.item ? galeria.itens.filter((i) => i.id === pedido.item) : galeria.itens;
    if (alvos.length === 0) return erro(req, 'Item nao encontrado.', 404);

    const urls = await assinar(sb, alvos.filter(i => !ehDrive(i.caminho)).map(i => i.caminho), SEGUNDOS_ORIGINAL);
    const originaisDrive = alvos.filter(i => ehDrive(i.caminho));
    if (originaisDrive.length) {
      try {
        const {data: link, error: eLink} = await sb.rpc('drive_galeria_link_bilhete', {
          p_galeria: galeria.galeriaId, p_token: token,
        });
        if (eLink || !uuid(link)) return erro(req, 'Não consegui autorizar este download.', 403);
        await Promise.all(originaisDrive.map(async i => {
          const url = await urlDrive({ galeria: galeria.galeriaId, item: i.id, permissao: 'baixar',
            vinculo: 'link', autorizacao: link });
          urls.set(i.caminho, url);
        }));
        if (alvos.some(i => !urls.has(i.caminho))) return erro(req, 'Um dos arquivos não pôde ser preparado.', 502);
      } catch {
        return erro(req, 'Originais indisponíveis no momento.', 502);
      }
    }
    await sb.rpc('registrar_download_galeria', {
      p_token: token,
      p_item: pedido.item ?? null,
      p_quem: pedido.quem ?? null,
    });

    return new Response(
      JSON.stringify({
        arquivos: alvos.map((i) => ({
          id: i.id,
          nome: i.nome,
          bytes: i.bytes,
          // A URL sai LIMPA, sem `&download=`. Quem cola esse parametro e o
          // front (`paraBaixar`, em dados/imagem.ts), porque o painel da equipe
          // baixa sem passar por aqui — assina direto, pelo RLS. Colar nos dois
          // lugares daria `&download=` duas vezes no dia em que alguem mexer so
          // num deles.
          url: urls.get(i.caminho) ?? null,
        })),
      }),
      { headers: cabecalhos(req) },
    );
  }

  // acao = abrir: a página da galeria.
  //
  // A capa entra na mesma leva de assinatura. Quase sempre ela JÁ está na lista
  // (é a miniatura de um dos itens), mas incluir explicitamente é o que garante
  // capa assinada se a foto escolhida sair da listagem por algum motivo.
  const caminhos = [
    ...galeria.itens.flatMap((i) =>
      [i.miniatura, i.tipo === 'video' ? i.poster : null].filter((c): c is string => !!c)
    ),
    ...(galeria.capa ? [galeria.capa] : []),
  ];
  const [urls, sec] = await Promise.all([
    assinar(sb, caminhos, SEGUNDOS_MINIATURA),
    sb.rpc('secoes_do_album', { p_galeria: galeria.galeriaId }),
  ]);
  // Se a migration ainda não chegou, o link continua mostrando todas as fotos.
  const secoes = sec.data as { secoes?: { id: string; nome: string }[]; porItem?: Record<string, string> } | null;

  return new Response(
    JSON.stringify({
      titulo: galeria.titulo,
      recado: galeria.recado,
      cliente: galeria.cliente,
      quando: galeria.quando,
      permiteDownload: galeria.permiteDownload,
      capa: galeria.capa ? (urls.get(galeria.capa) ?? null) : null,
      capaItemId: galeria.capaItemId ?? null,
      favoritos: galeria.favoritos,
      secoes: secoes?.secoes ?? [],
      itens: galeria.itens.map((i) => ({
        id: i.id,
        tipo: i.tipo,
        nome: i.nome,
        largura: i.largura,
        altura: i.altura,
        duracao: i.duracao,
        bytes: i.bytes,
        secaoId: secoes?.porItem?.[i.id] ?? null,
        // O caminho do original NÃO sai daqui. Ele só vira URL na ação de
        // baixar, que fica registrada. Senão o link vira hotlink eterno.
        miniatura: i.miniatura ? (urls.get(i.miniatura) ?? null) : null,
        poster: i.poster ? (urls.get(i.poster) ?? null) : null,
      })),
    }),
    { headers: cabecalhos(req) },
  );
});

