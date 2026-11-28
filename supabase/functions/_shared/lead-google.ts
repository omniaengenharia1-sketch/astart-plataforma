/**
 * Leitura do corpo que o Google Ads manda quando alguém preenche o formulário
 * de anúncio.
 *
 * ESTÁ AQUI, E NÃO DENTRO DA FUNCTION, PARA PODER SER TESTADO.
 *
 * `index.ts` chama `Deno.serve` ao ser importado, então nada que mora lá dá
 * para exercitar num teste de unidade. E é justamente aqui que ficam os erros
 * que `deno check` não pega:
 *
 *   · `user_column_data` é uma LISTA de pares `{column_id, string_value}`, não
 *     um objeto. Ler por posição passa no compilador e quebra no dia em que
 *     ela reordenar as perguntas do formulário;
 *   · os ids (`campaign_id`, `form_id`, ...) aparecem SEM aspas nos exemplos
 *     da documentação, mas o JSON real varia. `123` e `"123"` têm de cair na
 *     mesma linha do banco, senão metade dos leads fica sem campanha e a
 *     pergunta "qual anúncio me trouxe cliente" volta a não ter resposta.
 *
 * Campos que o Google documenta no primeiro nível: `lead_id`,
 * `user_column_data`, `api_version`, `form_id`, `campaign_id`, `google_key`,
 * `is_test`, `gcl_id`, `adgroup_id`, `creative_id`, `asset_group_id`,
 * `lead_stage`, `lead_submit_time`.
 */

/** Id que pode chegar como número OU como texto. */
export function texto(v: unknown): string | null {
  if (typeof v === 'string') return v.trim() || null;
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  if (typeof v === 'bigint') return String(v);
  return null;
}

type Coluna = { column_id?: unknown; string_value?: unknown };

/**
 * `user_column_data` -> mapa por `column_id`.
 *
 * Os ids que o Google documenta: `FULL_NAME`, `FIRST_NAME`, `LAST_NAME`,
 * `EMAIL`, `PHONE_NUMBER` (em E.164), `COMPANY_NAME`, `CITY`, `JOB_TITLE`,
 * `WORK_EMAIL`. A lista cresce quando ela acrescenta pergunta, e é por isso
 * que a leitura é por nome e o resto da carga fica guardado cru.
 */
export function lerCampos(bruto: unknown): Record<string, string> {
  const fora: Record<string, string> = {};
  if (!Array.isArray(bruto)) return fora;
  for (const item of bruto as Coluna[]) {
    const id = texto(item?.column_id)?.toUpperCase();
    const valor = texto(item?.string_value);
    // O primeiro vence: campo repetido é erro do formulário, e sobrescrever em
    // silêncio esconderia qual dos dois o funil recebeu.
    if (id && valor && !(id in fora)) fora[id] = valor;
  }
  return fora;
}

/** O nome: `FULL_NAME`, ou primeiro + último quando o formulário pede separado. */
export function nomeDe(c: Record<string, string>): string | null {
  const inteiro = c.FULL_NAME;
  if (inteiro) return inteiro;
  const partes = [c.FIRST_NAME, c.LAST_NAME].filter(Boolean);
  return partes.length > 0 ? partes.join(' ') : null;
}

/**
 * Envio de teste do painel do Google.
 *
 * A documentação diz que o teste vem com `is_test: true`, mas NÃO garante que
 * o botão "enviar dados de teste" preenche o campo. Então a ausência não é
 * prova de lead de verdade — é só o que dá para saber daqui. Aceita `"true"`
 * em texto porque JSON de integração troca booleano por string com frequência
 * suficiente para não valer a aposta.
 */
export function ehTeste(v: unknown): boolean {
  if (v === true) return true;
  return texto(v)?.toLowerCase() === 'true';
}

export type LeadDoGoogle = {
  externoId: string | null;
  nome: string | null;
  telefone: string | null;
  email: string | null;
  empresa: string | null;
  campanha: string | null;
  formulario: string | null;
  anuncio: string | null;
  clique: string | null;
  teste: boolean;
};

export function lerLeadDoGoogle(corpo: Record<string, unknown>): LeadDoGoogle {
  const campos = lerCampos(corpo.user_column_data);
  return {
    externoId: texto(corpo.lead_id),
    nome: nomeDe(campos),
    telefone: campos.PHONE_NUMBER ?? null,
    email: campos.EMAIL ?? campos.WORK_EMAIL ?? null,
    empresa: campos.COMPANY_NAME ?? null,
    campanha: texto(corpo.campaign_id),
    formulario: texto(corpo.form_id),
    // `creative_id` é o anúncio; `adgroup_id` é o grupo. Guarda o mais
    // específico que vier, que é o que responde "qual anúncio".
    anuncio: texto(corpo.creative_id) ?? texto(corpo.adgroup_id),
    clique: texto(corpo.gcl_id),
    teste: ehTeste(corpo.is_test),
  };
}

/** Comparação de tempo constante: `===` vaza o segredo pelo relógio. */
export function igualSemVazar(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  if (x.length !== y.length) return false;
  let diferenca = 0;
  for (let i = 0; i < x.length; i += 1) diferenca |= x[i] ^ y[i];
  return diferenca === 0;
}
