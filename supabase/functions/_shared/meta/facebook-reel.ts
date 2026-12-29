// Reels de Páginas usam o protocolo próprio documentado em
// https://developers.facebook.com/documentation/video-api/guides/reels-publishing
// Este módulo só opera quando o canal for homologado explicitamente.
import { chamarGraph, versaoApi, type RegistroChamada } from '../graph.ts';
import { erroPermanente, erroTransitorio, FalhaPasso } from '../erros.ts';
import type { MidiaEntrada, ResultadoContainer, ResultadoPublicacao, StatusContainer } from '../adaptador.ts';

export const PREFIXO_REEL_FB='fb-reel:';
export function idReelFacebook(containerId:string):string|null{
 const m=/^fb-reel:(\d+)$/.exec(containerId);return m?.[1]??null;
}
export function conferirReelFacebook(m:MidiaEntrada):void{
 if(!m.mime.startsWith('video/')||m.largura===null||m.altura===null||m.largura<540||m.altura<960||Math.abs(m.largura/m.altura-9/16)>.01||m.duracao_segundos===null||m.duracao_segundos<3||m.duracao_segundos>90)
   throw new FalhaPasso(erroPermanente('formato_reel_facebook','O Reel da Página precisa de vídeo vertical 9:16, mínimo 540 × 960 e de 3 a 90 segundos.'));
}
function pedirOk(sucesso:unknown,codigo:string,mensagem:string):void{
 if(sucesso!==true)throw new FalhaPasso(erroTransitorio(codigo,mensagem));
}
export async function criarReelFacebook(pageId:string,token:string,midia:MidiaEntrada):Promise<ResultadoContainer>{
 conferirReelFacebook(midia);
 const {dados,registro}=await chamarGraph<{video_id?:string}>({metodo:'POST',caminho:`${pageId}/video_reels`,token,operacao:'fb.reel_iniciar',corpo:{upload_phase:'start'}});
 const videoId=dados?.video_id;
 if(typeof videoId!=='string'||!/^\d+$/.test(videoId))throw new FalhaPasso(erroPermanente('fb_reel_sem_id','A Meta não retornou um identificador válido de vídeo.'));
 // Não seguimos um URL arbitrário vindo da resposta externa com o token.
 const url=`https://rupload.facebook.com/video-upload/${versaoApi()}/${videoId}`;
 const inicio=Date.now();
 let status:number;
 let ok=false;
 try{
   const resp=await fetch(url,{method:'POST',headers:{Authorization:`OAuth ${token}`,file_url:midia.url},redirect:'error',signal:AbortSignal.timeout(25000)});
   status=resp.status;
   const body=await resp.json() as {success?:boolean};
   ok=resp.ok&&body.success===true;
 }catch{
   throw new FalhaPasso(erroTransitorio('fb_reel_upload_interrompido','O envio do Reel à Meta foi interrompido. Nenhum conteúdo foi publicado.'));
 }
 // Não persistimos a URL assinada de mídia nem o token nos eventos.
 const registroUpload:RegistroChamada={operacao:'fb.reel_upload',metodo:'POST',url,status,resposta:{success:ok},duracao_ms:Date.now()-inicio};
 pedirOk(ok,'fb_reel_upload_falhou','A Meta não confirmou o carregamento do Reel. Nenhum conteúdo foi publicado.');
 return {containerId:PREFIXO_REEL_FB+videoId,aguardarProcessamento:true,registros:[registro,registroUpload]};
}
export async function verificarReelFacebook(token:string,videoId:string):Promise<StatusContainer>{
 const {dados,registro}=await chamarGraph<{status?:{video_status?:string;uploading_phase?:{status?:string};processing_phase?:{status?:string};publishing_phase?:{status?:string;publish_status?:string}}}>({metodo:'GET',caminho:videoId,token,operacao:'fb.reel_status',params:{fields:'status'}});
 const s=dados?.status;
 const fase=s?.publishing_phase?.publish_status;
 if(fase==='published')return {estado:'publicado',registros:[registro]};
 if(['error','expired','upload_failed'].includes(s?.video_status??'')||s?.processing_phase?.status==='error'||s?.uploading_phase?.status==='error'||fase==='error'||s?.publishing_phase?.status==='error')
   return {estado:'erro',detalhe:'A Meta informou uma falha no processamento/publicação do Reel.',registros:[registro]};
 if(s?.video_status==='ready'&&(!fase||fase==='draft')&&s.publishing_phase?.status!=='in_progress')
   return {estado:'pronto',registros:[registro]};
 return {estado:'processando',registros:[registro]};
}
export async function finalizarReelFacebook(pageId:string,token:string,videoId:string,legenda:string):Promise<ResultadoPublicacao>{
 const {dados,registro}=await chamarGraph<{success?:boolean}>({metodo:'POST',caminho:`${pageId}/video_reels`,token,operacao:'fb.reel_finalizar',corpo:{video_id:videoId,upload_phase:'finish',video_state:'PUBLISHED',description:legenda||undefined}});
 pedirOk(dados?.success,'fb_reel_finalizacao_incerta','A Meta não confirmou o término do envio do Reel.');
 return {mediaId:videoId,aguardarConfirmacao:true,registros:[registro]};
}
