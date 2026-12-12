import { sb } from './supabase';

export const caminhoDoDrive = (c: string) => /^[0-9a-f-]{36}\/drive\/[0-9a-f-]{36}$/.test(c);

async function chamar<T>(funcao: string, body?: FormData | Record<string, unknown>): Promise<T> {
  if (!sb) throw new Error('A plataforma está no modo de exemplo.');
  const { data, error } = await sb.functions.invoke(funcao, { method: 'POST', body });
  if (error) {
    const ctx=(error as {context?:unknown}).context;
    const resposta=ctx instanceof Response ? await ctx.json().catch(()=>null):null;
    throw new Error(resposta?.erro || 'Não consegui concluir a operação no Drive.');
  }
  return data as T;
}
export function chamarDriveItens<T>(acao:'destino'|'subir'|'baixar',galeria:string,body?:FormData) {
  const params = new URLSearchParams({acao,galeria});
  return chamar<T>(`galeria-drive-itens?${params}`,body);
}
export const chamarConexaoDrive = <T>(body: Record<string,unknown>) => chamar<T>('galeria-drive-conexao',body);
