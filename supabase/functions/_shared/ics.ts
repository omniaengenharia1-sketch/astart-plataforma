// =============================================================================
// ics.ts — o arquivo de calendário que vai anexado no convite (0091).
//
// Mora aqui, e não dentro da function, por um motivo prático: assim dá para
// gerar um `.ics` e OLHAR para ele sem subir a function inteira. O formato é
// cheio de regra pequena — CRLF, dobra em 75 colunas, vírgula escapada — e
// errar uma delas faz o calendário recusar o arquivo em silêncio, que é o
// jeito mais caro de descobrir.
// =============================================================================

export interface ConviteNaFila {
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

/** `2026-11-28T15:00:00Z` -> `20261128T150000Z`, que é o formato do iCalendar. */
export function emUTC(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/** Dia inteiro vai como DATE, sem hora, senão o calendário mostra 00:00. */
export function emData(iso: string, fuso: string): string {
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
export function escapar(t: string): string {
  return t.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** Linha de iCalendar não passa de 75 octetos; o resto continua com um espaço. */
export function dobrar(linha: string): string {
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

export function montarIcs(c: ConviteNaFila, organizadorEmail: string): string {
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
      `ORGANIZER;CN=${escapar(c.organizador ?? 'Astart Studio')}:mailto:${organizadorEmail}`),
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

