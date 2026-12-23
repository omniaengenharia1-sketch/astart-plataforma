import { sb } from './supabase';
import { criarPublicacaoExemplo } from './mock';
import type { PublicacaoNova, TipoPeca } from './tipos';

export interface RecursosAssistidos {
  link: string; textoLink: string; mencao: string; enquete: string; localizacao: string; musica: string;
}
export const RECURSOS_VAZIOS: RecursosAssistidos = { link:'',textoLink:'',mencao:'',enquete:'',localizacao:'',musica:'' };
export type EstadoAssistido = 'rascunho'|'pendente'|'concluida'|'cancelada';
export interface PublicacaoAssistida extends RecursosAssistidos {
  id: string; clienteId: string; clienteNome: string; titulo:string; tipo:TipoPeca;
  legenda:string; hashtags:string; conta:string; quando:string|null; estado:EstadoAssistido;
}
export const ROTULO_ASSISTIDO: Record<EstadoAssistido,string> = {
  rascunho:'rascunho assistido',pendente:'aguardando finalização',concluida:'confirmada manualmente',cancelada:'cancelada',
};
const exemplo = new Map<string, PublicacaoAssistida>();
export function linkValido(s:string):boolean {
  if (!s.trim()) return true;
  try { const u=new URL(s);return u.protocol==='https:' && !!u.hostname && !u.username && !u.password && s.length<=2048; } catch { return false; }
}
export function temRecurso(r:RecursosAssistidos):boolean {
  return [r.link,r.mencao,r.enquete,r.localizacao,r.musica].some(x=>x.trim());
}
export async function criarAssistida(p:PublicacaoNova,r:RecursosAssistidos,conta:string):Promise<string> {
  if(!linkValido(r.link)||!temRecurso(r)||p.contas.length!==1)throw Error('Escolha uma conta e informe os recursos a adicionar.');
  if(!sb){
    const id=criarPublicacaoExemplo({...p,contas:[]});
    exemplo.set(id,{...r,id,clienteId:p.clienteId,clienteNome:'Cliente exemplo',titulo:p.titulo,tipo:p.tipo,legenda:p.legenda,hashtags:p.hashtags,conta,quando:null,estado:'rascunho'});
    return id;
  }
  const {data,error}=await sb.rpc('criar_publicacao_assistida',{p_cliente:p.clienteId,p_titulo:p.titulo,p_tipo:p.tipo,p_legenda:p.legenda,p_hashtags:p.hashtags,p_conta:p.contas[0],p_link:r.link,p_texto_link:r.textoLink,p_mencao:r.mencao,p_enquete:r.enquete,p_localizacao:r.localizacao,p_musica:r.musica});
  if(error)throw Error(error.message);return data as string;
}
export async function programarAssistida(id:string,quando:string,titulo:string,legenda:string,hashtags:string) {
  if(!sb){ const a=exemplo.get(id);if(!a)throw Error('Rascunho não encontrado.');const iso=new Date(quando).toISOString();exemplo.set(id,{...a,titulo,legenda,hashtags,quando:iso,estado:'pendente'});return iso; }
  const {data,error}=await sb.rpc('programar_publicacao_assistida',{p_post:id,p_quando:quando,p_titulo:titulo,p_legenda:legenda,p_hashtags:hashtags});
  if(error)throw Error(error.message);return data as string;
}
export async function listarAssistidas(clienteId?:string):Promise<PublicacaoAssistida[]>{
  if(!sb)return [...exemplo.values()].filter(a=>!clienteId||a.clienteId===clienteId);
  const {data,error}=await sb.rpc('listar_publicacoes_assistidas',{p_cliente:clienteId??null});
  if(error)throw Error(error.message);
  return (data??[]) as PublicacaoAssistida[];
}
export async function encerrarAssistida(id:string,concluida:boolean) {
  if(!sb){const a=exemplo.get(id);if(a)exemplo.set(id,{...a,estado:concluida?'concluida':'cancelada'});return;}
  const {error}=await sb.rpc('encerrar_publicacao_assistida',{p_post:id,p_concluida:concluida});
  if(error)throw Error(error.message);
}
