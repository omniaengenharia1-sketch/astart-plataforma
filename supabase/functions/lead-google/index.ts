// =============================================================================
// lead-google — o lead do formulário de anúncio do Google cai no comercial.
//
// A dona: "aí chega um lead pra mim, daí ele vai direto pro sistema, o sistema
// registra esse lead".
//
// COMO O GOOGLE MANDA
//
// No painel do Google Ads, o formulário de lead tem "Webhook": endereço + uma
// chave que ela escolhe. A cada lead, o Google faz um POST com um JSON. A
// chave NÃO vem em cabeçalho: vem DENTRO do corpo, no campo `google_key`. É
// um detalhe que custa uma tarde quando se assume o contrário.
//
// QUEM AUTORIZA ESTA FUNÇÃO NÃO É O JWT
//
// Quem chama é o Google, que não tem conta aqui. A conferência é o
// `google_key` do corpo, comparado com o segredo que mora no Vault. Por isso
// ela entra na lista SEM_JWT do deploy, igual à `asaas-webhook`.
//
// A comparação é de tempo constante. Comparar segredo com `===` vaza por
// quanto tempo a comparação demora, por onde ele começa a divergir — e
// adivinhar byte a byte é ataque conhecido, não teoria.
//
// A RESPOSTA É PARTE DO CONTRATO, e aqui ela decide se um lead se perde
//
// A documentação do Google é explícita: 200 = recebido, não reenvia; 4XX =
// não reenvia; 5XX = reenvia. Então:
//
//   · 200 para tudo que a gente ACEITOU — inclusive lead repetido e inclusive
//     lead que entrou na caixa mas falhou ao virar cartão. O registro está
//     guardado, aparece na tela com o erro escrito, e dá para recuperar à mão.
//     Reenviar bateria no mesmo bug e, depois das tentativas, o Google
//     desistiria — e aí sim o lead teria sumido sem deixar rastro;
//   · 4XX só quando reenviar não resolveria NUNCA: chave errada, corpo que
//     não é JSON, lead sem `lead_id`;
//   · 5XX só quando o erro é nosso e passageiro: banco fora do ar, cofre
//     ilegível. Aí reenviar é exatamente o certo.
//
// IDEMPOTÊNCIA
//
// O Google avisa, com estas palavras, que "a single lead is not guaranteed to
// be delivered exactly once". Receber o mesmo lead duas vezes é caso normal,
// não exceção. Quem resolve é o banco: `leads_recebidos (origem, externo_id)`
// é unique, e o reenvio vira no-op dentro da mesma transação.
//
// A leitura do corpo mora em `_shared/lead-google.ts` para poder ser testada:
// o que está neste arquivo só roda com uma requisição de verdade.
// =============================================================================

import { createClient } from 'jsr:@supabase/supabase-js@2';

import { igualSemVazar, lerLeadDoGoogle, texto } from '../_shared/lead-google.ts';

function json(status: number, corpo: unknown): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

/**
 * Quem abriu este endereço no navegador merece uma frase, não um JSON.
 *
 * Ela colou a URL na barra do Safari do iPhone e recebeu `{"erro":"Use
 * POST."}`. Está tecnicamente certo e é inútil: parece defeito, e não é — é a
 * function recusando o único jeito que um navegador sabe pedir. O endereço não
 * é uma página, é uma caixa de entrega.
 *
 * O status continua 405, porque para uma máquina a resposta não mudou. O que
 * muda é que, para uma PESSOA, ele passa a explicar o que fazer em vez de
 * mandar ela adivinhar.
 */
function paginaParaGente(): Response {
  return new Response(
    `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Entrada de leads do Google Ads</title>
<style>
  :root { color-scheme: dark light }
  body { margin:0; min-height:100vh; display:grid; place-items:center;
         background:#0b0b0c; color:#f2f2f3; padding:24px;
         font:16px/1.6 ui-sans-serif,system-ui,-apple-system,sans-serif }
  main { max-width:30rem }
  h1 { font-size:1.35rem; margin:0 0 .75rem }
  p { margin:0 0 .9rem; color:#c9c9cc }
  strong { color:#f2f2f3 }
</style></head>
<body><main>
  <h1>Esta página não é para abrir.</h1>
  <p>Este endereço é a <strong>caixa de entrada dos leads do Google Ads</strong>.
     Ele não mostra nada no navegador, e isso é o esperado.</p>
  <p>Cole este endereço no campo de <strong>webhook</strong> do formulário de
     lead, dentro do painel do Google Ads. Os leads que chegarem por ele
     aparecem em <strong>Comercial</strong>, no bloco “chegou do anúncio”.</p>
</main></body></html>`,
    {
      status: 405,
      headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
    },
  );
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method !== 'POST') {
    // Navegador diz que aceita HTML; o Google e qualquer outro programa, não.
    // Então a pessoa recebe a frase e a máquina continua recebendo o JSON.
    return (req.headers.get('accept') ?? '').includes('text/html')
      ? paginaParaGente()
      : json(405, { erro: 'Use POST. Este endereço recebe o lead do formulário do Google Ads.' });
  }

  const url = Deno.env.get('SUPABASE_URL');
  const servico = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !servico) return json(500, { erro: 'Function mal configurada.' });
  const sb = createClient(url, servico, { auth: { persistSession: false } });

  let corpo: Record<string, unknown>;
  try {
    corpo = await req.json() as Record<string, unknown>;
  } catch {
    // 4XX: reenviar o mesmo corpo inválido daria no mesmo.
    return json(400, { erro: 'Corpo não é JSON.' });
  }
  if (corpo === null || typeof corpo !== 'object' || Array.isArray(corpo)) {
    return json(400, { erro: 'Corpo não é um objeto JSON.' });
  }

  // O cofre não é lido daqui direto: o PostgREST não expõe o schema `vault`,
  // e expor seria abrir a porta dos segredos. Quem lê é uma função do banco,
  // `security definer`, liberada só para o service role (0092).
  const { data: segredo, error: eSeg } = await sb.rpc('chave_do_lead_google');
  if (eSeg) return json(500, { erro: `Não consegui ler o cofre: ${eSeg.message}` });

  const esperado = segredo as string | null;
  if (!esperado) {
    // Sem chave cadastrada, aceitar qualquer POST seria deixar a porta do CRM
    // aberta para qualquer um encher o funil. 500 porque o problema é nosso e
    // tem conserto: cadastrar a chave. Enquanto isso o Google reenvia, e o
    // lead não se perde.
    return json(500, {
      erro: 'Falta `lead_google_key` no Vault. Sem ela não há como saber se o '
        + 'lead veio mesmo do Google. Cadastre com '
        + "select vault.create_secret('<chave>', 'lead_google_key');",
    });
  }

  // A chave vem NO CORPO, não em cabeçalho. É assim que o Google faz.
  const recebida = texto(corpo.google_key) ?? '';
  if (!igualSemVazar(recebida, esperado)) {
    console.error(JSON.stringify({ nivel: 'erro', detalhe: 'lead com google_key invalida' }));
    return json(401, { erro: 'Lead não autenticado.' });
  }

  const lead = lerLeadDoGoogle(corpo);

  if (!lead.externoId) {
    // Sem o id não há como evitar duplicata, e aceitar seria aceitar criar o
    // mesmo lead a cada reenvio. 4XX: reenviar não faria aparecer um id.
    return json(400, { erro: 'Lead sem `lead_id`: sem ele não há como evitar duplicata.' });
  }

  const { data, error } = await sb.rpc('registrar_lead_de_anuncio', {
    p_origem: 'google',
    p_externo_id: lead.externoId,
    p_carga: corpo,
    p_nome: lead.nome,
    p_whatsapp: lead.telefone,
    p_email: lead.email,
    p_empresa: lead.empresa,
    p_campanha: lead.campanha,
    p_formulario: lead.formulario,
    p_anuncio: lead.anuncio,
    p_clique: lead.clique,
    p_teste: lead.teste,
  });

  if (error) {
    // 5XX de propósito: o erro é nosso, o Google reenvia, e reenviar é o certo.
    console.error(JSON.stringify({ nivel: 'erro', lead: lead.externoId, detalhe: error.message }));
    return json(500, { erro: error.message });
  }

  const r = (data ?? {}) as { novo?: boolean; lead?: string | null; erro?: string | null };
  if (r.erro) {
    // Entrou na caixa de entrada e falhou ao virar cartão. 200: o registro
    // está guardado e aparece na tela com este motivo. Reenviar bateria no
    // mesmo erro até o Google desistir — e aí o lead sumiria de vez.
    console.error(JSON.stringify({ nivel: 'erro', lead: lead.externoId, detalhe: r.erro }));
  }

  // O Google quer 200 para parar de reenviar. O corpo não é lido por ele; os
  // campos abaixo servem para quando alguém for ler o log desta function.
  return json(200, { novo: r.novo === true, teste: lead.teste, lead: r.lead ?? null });
});
