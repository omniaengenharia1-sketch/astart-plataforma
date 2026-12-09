import { sb } from './supabase';

export const ETAPAS = [
  ['rascunho', 'Rascunho'], ['producao', 'Em produção'], ['revisao', 'Em revisão'],
  ['aprovado', 'Aprovado'], ['pausado', 'Em espera'],
] as const;
export const FORMATOS = ['Estático', 'Carrossel', 'Reel', 'Story', 'Outro'] as const;
export type EntradaEditorial = {
  titulo: string; data_prevista: string | null; formato: (typeof FORMATOS)[number];
  etapa: (typeof ETAPAS)[number][0]; copy: string; legenda: string; notas: string;
};
export type CartaoEditorial = EntradaEditorial & { id: string; origem: string };
type Importado = EntradaEditorial & { origem: string };

const CAMPOS = 'id,origem,titulo,data_prevista,formato,etapa,copy,legenda,notas';
const prefixo = 'astart-exemplo-planejamento:';
function ordenar(a: CartaoEditorial[]) {
  return a.sort((x, y) => (x.data_prevista ?? '9999').localeCompare(y.data_prevista ?? '9999')
    || x.titulo.localeCompare(y.titulo, 'pt-BR'));
}
function lerLocal(id: string): CartaoEditorial[] {
  return JSON.parse(localStorage.getItem(prefixo + id) ?? '[]') as CartaoEditorial[];
}

export async function listarEditorial(clienteId: string): Promise<CartaoEditorial[]> {
  if (!sb) return ordenar(lerLocal(clienteId));
  const resultado: CartaoEditorial[] = [];
  for (let de = 0; ; de += 500) {
    const { data, error } = await sb.from('cartoes_editoriais').select(CAMPOS)
      .eq('cliente_id', clienteId).order('id').range(de, de + 499);
    if (error || !data) throw new Error('Não consegui carregar os cartões.');
    resultado.push(...data as unknown as CartaoEditorial[]);
    if (data.length < 500) return ordenar(resultado);
  }
}

export function validarEditorial(v: unknown): EntradaEditorial {
  if (!v || typeof v !== 'object') throw new Error('Cartão inválido.');
  const o = v as Record<string, unknown>;
  const campo = (k: string, max: number) => {
    const s = o[k];
    if (typeof s !== 'string' || s.length > max) throw new Error('Campo inválido no cartão: ' + k);
    return s.trim();
  };
  const titulo = campo('titulo', 240);
  if (!titulo) throw new Error('Escreva o título da peça.');
  const data = o['data_prevista'];
  if (data !== null && (typeof data !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data) || data.startsWith('0000')
    || !Number.isFinite(Date.parse(data)) || new Date(data).toISOString().slice(0, 10) !== data)) {
    throw new Error('A data deve ser válida no formato AAAA-MM-DD.');
  }
  const formato = FORMATOS.find((f) => f === o['formato']);
  const etapa = ETAPAS.find(([e]) => e === o['etapa'])?.[0];
  if (!formato || !etapa) throw new Error('Formato ou etapa não reconhecidos.');
  return { titulo, data_prevista: data, formato, etapa, copy: campo('copy', 18000), legenda: campo('legenda', 12000), notas: campo('notas', 10000) };
}

export function lerImportacaoEditorial(texto: string): Importado[] {
  let bruto: unknown;
  try { bruto = JSON.parse(texto); } catch { throw new Error('O arquivo não é um JSON válido.'); }
  if (!Array.isArray(bruto) || !bruto.length || bruto.length > 100) throw new Error('Use um arquivo com 1 a 100 cartões.');
  const chaves = new Set<string>();
  return bruto.map((value: unknown, i: number) => {
    try {
      const dado = validarEditorial(value);
      const origem = (value as Record<string, unknown>)['origem'];
      if (typeof origem !== 'string' || !/^[a-z\d][a-z\d_.:-]{0,119}$/i.test(origem) || chaves.has(origem)) {
        throw new Error('Falta um código de origem único.');
      }
      chaves.add(origem);
      return { ...dado, origem };
    } catch (e) { throw new Error('Cartão ' + (i + 1) + ': ' + (e instanceof Error ? e.message : 'inválido')); }
  });
}

export async function salvarEditorial(clienteId: string, entrada: EntradaEditorial, id: string | null) {
  const v = validarEditorial(entrada);
  if (!sb) {
    const todos = lerLocal(clienteId);
    const antigo = todos.find((x) => x.id === id);
    if (id && !antigo) throw new Error('Não encontrei o cartão para editar.');
    const dado = antigo ? { ...antigo, ...v } : { ...v, id: crypto.randomUUID(), origem: crypto.randomUUID() };
    localStorage.setItem(prefixo + clienteId, JSON.stringify([...todos.filter((x) => x.id !== id), dado]));
    return dado;
  }
  const q = id
    ? sb.from('cartoes_editoriais').update(v).eq('cliente_id', clienteId).eq('id', id)
    : sb.from('cartoes_editoriais').insert({ ...v, cliente_id: clienteId });
  const { data, error } = await q.select(CAMPOS).single();
  if (error || !data) throw new Error('Não consegui salvar o cartão. Confira seu acesso e tente de novo.');
  return data as unknown as CartaoEditorial;
}

export async function importarEditorial(clienteId: string, lote: Importado[]) {
  if (!sb) {
    const atual = lerLocal(clienteId);
    const chaves = new Set(atual.map((x) => x.origem));
    const novas = lote.filter((v) => !chaves.has(v.origem));
    localStorage.setItem(prefixo + clienteId, JSON.stringify([...atual, ...novas.map((p) => ({ ...p, id: crypto.randomUUID() }))]));
    return novas.length;
  }
  const { data, error } = await sb.from('cartoes_editoriais').upsert(
    lote.map((v) => ({ ...v, cliente_id: clienteId })),
    { onConflict: 'cliente_id,origem', ignoreDuplicates: true },
  ).select('id');
  if (error || !data) throw new Error('Não consegui importar os cartões. Nada foi enviado às redes.');
  return data.length;
}
