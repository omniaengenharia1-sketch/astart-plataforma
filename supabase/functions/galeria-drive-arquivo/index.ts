import {createClient} from 'jsr:@supabase/supabase-js@2';
import {cabecalhosCors, origemPermitida} from '../_shared/cors.ts';
import {abrirDrive, bilhetesDrive, envDrive} from '../_shared/galeria-drive-runtime.ts';
import {serveDriveOriginal} from '../_shared/galeria-drive-stream.ts';

const sb=createClient(envDrive('SUPABASE_URL'),envDrive('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false}});
const serve=serveDriveOriginal({
  async verify(ticket){return (await bilhetesDrive()).verify(ticket);},
  async resolve(g){
    const args={p_galeria:g.galeria,p_item:g.item,p_baixar:g.permissao==='baixar'};
    const q=g.vinculo==='link'
      ? sb.rpc('drive_galeria_original_por_link',{...args,p_link:g.autorizacao})
      : sb.rpc('drive_galeria_original_por_sessao',{...args,p_sessao:g.autorizacao});
    const {data,error}=await q.maybeSingle<{arquivo_id:string;pasta_id:string;nome:string;mime:string;bytes:number}>();
    if(error)throw new Error('Não foi possível conferir o item.');
    return data;
  },
  async read(id,range,signal){return (await abrirDrive(sb)).drive.readOriginal(id,range,signal);},
  headers:req=>cabecalhosCors(origemPermitida(req)),
});
Deno.serve((req)=>serve(req,new URL(req.url).searchParams.get('ticket')??''));
