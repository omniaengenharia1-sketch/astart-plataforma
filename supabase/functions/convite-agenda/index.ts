// =============================================================================
// convite-agenda — manda o convite de calendário por e-mail.
//
// A dona: "se eu coloco eu e a Raquel, aí eu quero que mande um invite para o
// e-mail dela para ela colocar isso na agenda dela".
//
// POR QUE UM `.ics` E NÃO UM CONVITE DO GOOGLE
//
// A ponte com o Google (0079) usa uma CONTA DE SERVIÇO, e conta de serviço não
// convida participante: a API recusa `attendees` sem delegação de domínio, que
// exige Workspace — e o e-mail da Astart é do cPanel. O `.ics` resolve melhor
// do que resolveria o Google, aliás: funciona para quem usa Gmail, Outlook,
// iPhone ou nada disso.
//
// O QUE FAZ UM `.ics` SER ACEITO COMO CONVITE, e não como anexo qualquer
//
//   · `METHOD:REQUEST` no corpo E no `content-type` do anexo. Sem o method
//     no content-type, o Gmail mostra um arquivo para baixar em vez do
//     botão "Sim / Talvez / Não";
//   · `UID` estável — o id do compromisso. É por ele que o calendário sabe
//     que a segunda mensagem é A MESMA reunião, e corrige em vez de criar
//     uma segunda;
//   · `SEQUENCE` maior a cada atualização. Com o número igual, o calendário
//     ignora a mudança em silêncio e a pessoa fica com o horário velho;
//   · `ORGANIZER` e `ATTENDEE` com `mailto:`. Sem organizador, parte dos
//     clientes trata como evento solto e não oferece responder.
//
// O cancelamento é o mesmo arquivo com `METHOD:CANCEL` e `STATUS:CANCELLED`.
// =============================================================================

import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';

const LOTE = 25;
const REMETENTE = Deno.env.get('AVISOS_REMETENTE')
  ?? 'Astart Studio <projetos@astartstudio.com.br>';
/** O endereço que vai no ORGANIZER. Tem de ser um e-mail de verdade. */
const ORGANIZADOR_EMAIL = (REMETENTE.match(/<([^>]+)>/)?.[1] ?? REMETENTE).trim();

interface ConviteNaFila {
  id: string;
  compromisso: string;
  acao: 'convite' | 'cancelamento';
  sequencia: number;
  titulo: string;
  quando: string;
  terminaEm: string | null;
  diaInteiro: boolean;
  fuso: string;
  local: string | null;
  observacao: string | null;
  organizador: string | null;
  email: string;
  nome: string | null;
  quem: 'equipe' | 'cliente';
}

function exigir(nome: string): string {
  const v = Deno.env.get(nome);
  if (!v) throw new Error(`Falta ${nome} nesta function.`);
  return v;
}

async function chaveDoResend(sb: SupabaseClient): Promise<string> {
  const { data, error } = await sb.rpc('segredo_do_cofre', { p_nome: 'resend_api_key' });
  if (error) throw new Error(`Não consegui ler a chave do Resend: ${error.message}`);
  const chave = (data as string | null)?.trim();
  if (!chave) {
    throw new Error(
      'A chave do Resend não está no Vault. Cadastre com '
      + "select vault.create_secret('<chave>', 'resend_api_key');",
    );
  }
  return chave;
}

/** `2026-11-28T15:00:00Z` -> `20261128T150000Z`, que é o formato do iCalendar. */
function emUTC(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/** Dia inteiro vai como DATE, sem hora, senão o calendário mostra 00:00. */
function emData(iso: string, fuso: string): string {
  const d = new Intl.DateTimeFormat('en-CA', {
    timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(iso));
  return d.replace(/-/g, '');
}

/**
 * Texto de iCalendar escapa vírgula, ponto-e-vírgula e barra invertida, e
 * quebra de linha vira `\n` literal. Sem isso, um título com vírgula corta o
 * campo ao meio e o arquivo inteiro é recusado.
 */
function escapar(t: string): string {
  return t.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** Linha de iCalendar não passa de 75 octetos; o resto continua com um espaço. */
function dobrar(linha: string): string {
  if (linha.length <= 73) return linha;
  const partes: string[] = [linha.slice(0, 73)];
  let resto = linha.slice(73);
  while (resto.length > 72) {
    partes.push(' ' + resto.slice(0, 72));
    resto = resto.slice(72);
  }
  if (resto) partes.push(' ' + resto);
  return partes.join('\r\n');
}

function montarIcs(c: ConviteNaFila): string {
  const cancelando = c.acao === 'cancelamento';
  const metodo = cancelando ? 'CANCEL' : 'REQUEST';

  const inicio = c.diaInteiro
    ? `DTSTART;VALUE=DATE:${emData(c.quando, c.fuso)}`
    : `DTSTART:${emUTC(c.quando)}`;

  // Sem fim marcado, uma hora. Evento sem duração aparece como um risco de
  // um minuto na agenda e some no meio dos outros.
  const fim = c.diaInteiro
    ? `DTEND;VALUE=DATE:${emData(
        new Date(new Date(c.quando).getTime() + 86400000).toISOString(), c.fuso)}`
    : `DTEND:${emUTC(c.terminaEm
        ?? new Date(new Date(c.quando).getTime() + 3600000).toISOString())}`;

  const linhas = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Astart Studio//Plataforma//PT-BR',
    'CALSCALE:GREGORIAN',
    `METHOD:${metodo}`,
    'BEGIN:VEVENT',
    `UID:${c.compromisso}@astartstudio.com.br`,
    `DTSTAMP:${emUTC(new Date().toISOString())}`,
    `SEQUENCE:${c.sequencia}`,
    inicio,
    fim,
    dobrar(`SUMMARY:${escapar(c.titulo)}`),
    c.local ? dobrar(`LOCATION:${escapar(c.local)}`) : null,
    c.observacao ? dobrar(`DESCRIPTION:${escapar(c.observacao)}`) : null,
    dobrar(
      `ORGANIZER;CN=${escapar(c.organizador ?? 'Astart Studio')}:mailto:${ORGANIZADOR_EMAIL}`),
    dobrar(
      `ATTENDEE;CN=${escapar(c.nome ?? c.email)};ROLE=REQ-PARTICIPANT;`
      + `PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:${c.email}`),
    `STATUS:${cancelando ? 'CANCELLED' : 'CONFIRMED'}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter((x): x is string => x !== null);

  // CRLF, não LF: o RFC pede, e alguns clientes recusam o arquivo sem isso.
  return linhas.join('\r\n') + '\r\n';
}

function quando(c: ConviteNaFila): string {
  if (c.diaInteiro) {
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone: c.fuso, day: '2-digit', month: 'long', year: 'numeric',
    }).format(new Date(c.quando)) + ' (dia inteiro)';
  }
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: c.fuso, day: '2-digit', month: 'long', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  }).format(new Date(c.quando));
}

function montarEmail(c: ConviteNaFila): { assunto: string; texto: string; html: string } {
  const cancelando = c.acao === 'cancelamento';
  const nome = c.nome?.split(' ')[0] ?? '';
  const ola = nome ? `Oi, ${nome}.` : 'Oi.';

  // Dois textos: a equipe sabe o que é uma captação, o cliente não precisa
  // saber como a agência se organiza por dentro.
  const abre = cancelando
    ? `${ola} ${c.quem === 'cliente'
        ? 'Precisamos desmarcar este compromisso:'
        : 'Este compromisso foi desmarcado:'}`
    : `${ola} ${c.quem === 'cliente'
        ? 'Passando a data que combinamos, para você já deixar na sua agenda:'
        : 'Você está neste compromisso:'}`;

  const linhas = [
    abre,
    '',
    c.titulo,
    quando(c),
    c.local ? `Onde: ${c.local}` : null,
    c.observacao ? '' : null,
    c.observacao,
    '',
    cancelando
      ? 'O anexo tira o compromisso da sua agenda.'
      : 'O anexo põe o compromisso na sua agenda — é só abrir e confirmar.',
    '',
    '— Astart Studio',
  ].filter((x): x is string => x !== null);

  const assunto = cancelando
    ? `Desmarcado: ${c.titulo}`
    : `${c.titulo} — ${quando(c)}`;

  const html = linhas
    .map((l) => (l === '' ? '<p style="margin:0 0 12px"></p>'
      : `<p style="margin:0 0 6px">${l.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`))
    .join('');

  return { assunto, texto: linhas.join('\n'), html };
}

Deno.serve(async (req: Request): Promise<Response> => {
  const responder = (corpo: unknown, status = 200) =>
    new Response(JSON.stringify(corpo), {
      status,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });

  if (req.method !== 'POST') return responder({ erro: 'Use POST.' }, 405);

  // Mesma porta das outras: quem chama é o cron, com o segredo.
  const segredo = Deno.env.get('TICK_SECRET');
  if (!segredo) return responder({ erro: 'TICK_SECRET não configurado nesta function.' }, 500);
  if (req.headers.get('x-tick-secret') !== segredo) {
    return responder({ erro: 'Não autorizado.' }, 401);
  }

  const sb = createClient(exigir('SUPABASE_URL'), exigir('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false },
  });

  const { data, error } = await sb.rpc('convites_de_agenda_para_enviar', { p_limite: LOTE });
  if (error) return responder({ erro: `Não consegui ler a fila: ${error.message}` }, 500);

  const fila = (data ?? []) as ConviteNaFila[];
  if (fila.length === 0) return responder({ enviados: 0, falharam: 0 });

  let chave: string;
  try {
    chave = await chaveDoResend(sb);
  } catch (x) {
    // A chave falta: ninguém da fila teve culpa, então ninguém queima
    // tentativa por isso. Devolve o lote inteiro com o motivo.
    const motivo = x instanceof Error ? x.message : 'Chave do Resend indisponível.';
    for (const c of fila) {
      await sb.rpc('convite_de_agenda_falhou', { p_id: c.id, p_erro: motivo });
    }
    return responder({ erro: motivo, devolvidos: fila.length }, 500);
  }

  let enviados = 0;
  const falhas: { id: string; motivo: string }[] = [];

  for (const c of fila) {
    try {
      const { assunto, texto, html } = montarEmail(c);
      const ics = montarIcs(c);

      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${chave}`,
          'content-type': 'application/json',
          // A MESMA chave para o mesmo convite. Se esta function morrer
          // depois de o Resend aceitar e antes de marcar enviado, o tick
          // seguinte repete a chamada e o Resend reconhece em vez de mandar
          // outro e-mail.
          'Idempotency-Key': `convite-${c.id}`,
        },
        body: JSON.stringify({
          from: REMETENTE,
          to: [c.email],
          subject: assunto,
          text: texto,
          html,
          attachments: [{
            filename: c.acao === 'cancelamento' ? 'cancelamento.ics' : 'convite.ics',
            content: btoa(unescape(encodeURIComponent(ics))),
            // O `method=` aqui é o que faz o Gmail mostrar os botões de
            // resposta em vez de um anexo para baixar.
            content_type: `text/calendar; charset=utf-8; method=${
              c.acao === 'cancelamento' ? 'CANCEL' : 'REQUEST'}`,
          }],
        }),
      });

      if (!r.ok) {
        const corpo = await r.text();
        throw new Error(`Resend respondeu ${r.status}: ${corpo.slice(0, 200)}`);
      }

      await sb.rpc('convite_de_agenda_enviado', { p_id: c.id });
      enviados += 1;
    } catch (x) {
      const motivo = x instanceof Error ? x.message : 'Falha desconhecida ao enviar.';
      await sb.rpc('convite_de_agenda_falhou', { p_id: c.id, p_erro: motivo });
      falhas.push({ id: c.id, motivo });
    }
  }

  return responder({ enviados, falharam: falhas.length, falhas });
});
