import { sb } from './supabase';
import { paraJpegDaMeta } from './derivadas';
import type { OpcoesMeta } from '../../../supabase/functions/_shared/meta/opcoes.ts';
export type { OpcoesMeta };
const exemplos = new Map<string,OpcoesMeta>();
const capasExemplo = new Map<string,string>();
export async function urlCapa(caminho: string): Promise<string|null> {
  if(!sb) return capasExemplo.get(caminho) ?? null;
  const {data,error} = await sb.storage.from('midias-posts').createSignedUrl(caminho,3600);
  if(error) throw Error(error.message);
  return data?.signedUrl ?? null;
}
export async function lerOpcoesMeta(postId:string):Promise<OpcoesMeta> {
  if(!sb) return exemplos.get(postId) ?? {};
  const {data,error}=await sb.rpc('publicacao',{p_post:postId});
  if(error) throw Error(error.message);
  return data?.metaOpcoes ?? {};
}
export async function salvarOpcoesMeta(postId:string,clienteId:string,opcoes:OpcoesMeta,capa?:File):Promise<void>{
  const dados={...opcoes};
  let nova:string|undefined;
  if(capa){
    const jpg=(await paraJpegDaMeta(capa)).arquivo;
    if(jpg.type!=='image/jpeg'||jpg.size>8000000) throw Error('A capa precisa ser JPEG de até 8 MB.');
    nova=`${clienteId}/${postId}/capa-${crypto.randomUUID()}.jpg`;
    if(sb){
      const {error}=await sb.storage.from('midias-posts').upload(nova,jpg,{contentType:'image/jpeg',upsert:false});
      if(error) throw Error(error.message);
    } else capasExemplo.set(nova,URL.createObjectURL(jpg));
    dados.capa_caminho=nova;delete dados.quadro_ms;
  }
  if(!sb){exemplos.set(postId,dados);return;}
  const {data,error}=await sb.rpc('salvar_opcoes_meta',{p_post:postId,p_opcoes:dados});
  if(error){
    if(nova) await sb.storage.from('midias-posts').remove([nova]);
    throw Error(error.message);
  }
  if(typeof data==='string' && data) await sb.storage.from('midias-posts').remove([data]);
}
