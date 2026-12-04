import { sb } from './supabase';
import type { SecaoGaleria } from './tipos';

export function esquemaDeSecoesIndisponivel(erro: { code?: string } | null): boolean {
  return !!erro?.code && ['42P01', '42703', 'PGRST204', 'PGRST205'].includes(erro.code);
}

export async function listarSecoesGaleria(galeriaId: string): Promise<SecaoGaleria[] | null> {
  if (!sb) return (await import('./mock')).secoesGaleriaExemplo(galeriaId);
  const { data, error } = await sb.from('galeria_secoes')
    .select('id,nome').eq('galeria_id', galeriaId).order('criada_em').order('id');
  // Uma publicação de front antes da migration não quebra entregas antigas.
  if (esquemaDeSecoesIndisponivel(error)) return null;
  if (error) throw new Error('Não consegui carregar as seções.');
  return (data ?? []) as SecaoGaleria[];
}

export async function criarSecaoGaleria(galeriaId: string, nome: string): Promise<SecaoGaleria> {
  const limpo = nome.trim();
  if (!limpo || limpo.length > 60) throw new Error('Escolha um nome de até 60 caracteres.');
  if (!sb) return (await import('./mock')).criarSecaoGaleriaExemplo(galeriaId, limpo);
  const { data, error } = await sb.from('galeria_secoes')
    .insert({ galeria_id: galeriaId, nome: limpo }).select('id,nome').single();
  if (error?.code === '23505') throw new Error('Já existe uma seção com esse nome.');
  if (error || !data) throw new Error('Não consegui criar a seção.');
  return data as SecaoGaleria;
}

export async function moverParaSecao(galeriaId: string, ids: string[], secaoId: string | null): Promise<void> {
  const unicos = [...new Set(ids)];
  if (unicos.length === 0) return;
  if (unicos.length > 1000) throw new Error('Selecione até 1.000 arquivos por vez.');
  if (!sb) {
    (await import('./mock')).moverParaSecaoExemplo(galeriaId, unicos, secaoId);
    return;
  }
  const { error } = await sb.rpc('mover_itens_galeria_para_secao', {
    p_galeria: galeriaId, p_itens: unicos, p_secao: secaoId,
  });
  if (error) throw new Error('Não consegui mover os arquivos. Confira se ainda estão nesta galeria.');
}
