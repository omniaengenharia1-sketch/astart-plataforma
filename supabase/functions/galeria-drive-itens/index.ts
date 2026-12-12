import {createClient} from 'jsr:@supabase/supabase-js@2';
import {cabecalhosCors, origemPermitida, preflight} from '../_shared/cors.ts';
import {abrirDrive, envDrive, sessaoDrive, urlDrive, uuid} from '../_shared/galeria-drive-runtime.ts';

const sb=createClient(envDrive('SUPABASE_URL'),envDrive('SUPABASE_SERVICE_ROLE_KEY'),{auth:{persistSession:false}});
const bucket=sb.storage.from('galerias');
const MB=1024*1024;
const ORIGINAL=30*MB, DERIVADA=900*1024;
const fotos=/^image\/(jpeg|png|webp|avif|heic|heif)$/;
const derivadas=new Set(['image/webp','image/jpeg']);
const inteiro=(v:unknown)=>typeof v==='number'&&Number.isInteger(v)&&v>0&&v<=65535;

function corpoLimitado(req:Request,limite:number) {
  let total=0;
  const stream=req.body?.pipeThrough(new TransformStream<Uint8Array,Uint8Array>({
    transform(parte,controller){
      total+=parte.byteLength;
      if(total>limite) return controller.error(new Error('Pedido acima do limite.'));
      controller.enqueue(parte);
    },
  }));
  return new Response(stream,{headers:{'Content-Type':req.headers.get('content-type')??''}});
}

Deno.serve(async(req)=>{
  const voo=preflight(req);if(voo)return voo;
  const origem=origemPermitida(req);
  const headers={...cabecalhosCors(origem),'Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8'};
  const send=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers});
  if(!origem||req.method!=='POST')return send({erro:'Pedido não autorizado.'},403);
  const sessao=await sessaoDrive(sb,req);
  if(!sessao)return send({erro:'Entre novamente na Astart.'},401);
  const loc=new URL(req.url);
  const galeria=loc.searchParams.get('galeria');
  const acao=loc.searchParams.get('acao');
  if(!uuid(galeria))return send({erro:'Galeria inválida.'},400);
  const args={p_galeria:galeria,p_sessao:sessao};
  try{
    if(acao==='baixar'){
      const {data:permitidos,error}=await sb.rpc('drive_galeria_itens_sessao',args);
      if(error)throw new Error();
      const ids=(permitidos??[]) as {item_id:string}[];
      const urls=await Promise.all(ids.map(async({item_id})=>({
        id:item_id,url:await urlDrive({galeria,item:item_id,permissao:'baixar',vinculo:'sessao',autorizacao:sessao}),
      })));
      return send({urls});
    }
    if(acao!=='subir'&&acao!=='destino')return send({erro:'Ação inválida.'},400);
    const {data:destino,error}=await sb.rpc('drive_galeria_destino',args).maybeSingle<{pasta_id:string|null}>();
    if(error)throw new Error();
    if(acao==='destino')return send({drive:!!destino});
    if(!destino)return send({erro:'Esta galeria não está habilitada no Drive.'},409);

    const entrada=await corpoLimitado(req,ORIGINAL+2*DERIVADA+32768).formData().catch(()=>null);
    if(!entrada)return send({erro:'Envie uma foto de até 30 MB.'},413);
    const arquivo=entrada.get('original'),mini=entrada.get('mini'),previa=entrada.get('previa');
    const largura=Number(entrada.get('largura')),altura=Number(entrada.get('altura'));
    if(!(arquivo instanceof File)||!(mini instanceof File)||!(previa instanceof File)||!fotos.test(arquivo.type)||
      !arquivo.size||arquivo.size>ORIGINAL||!inteiro(largura)||!inteiro(altura)||
      ![mini,previa].every(f=>derivadas.has(f.type)&&f.size>0&&f.size<=DERIVADA))
      return send({erro:'Formato, tamanho ou prévia da foto inválidos.'},422);
    const nome=Array.from(arquivo.name.replace(/[\/\\\x00-\x1f\x7f]/g,'_').trim()).slice(0,176).join('');
    if(!nome)return send({erro:'Nome de foto inválido.'},422);
    const {raiz,drive}=await abrirDrive(sb);
    let pasta=destino.pasta_id;
    if(!pasta){
      const {data:titulo,error:eTitulo}=await sb.from('galerias').select('titulo').eq('id',galeria).single();
      if(eTitulo||!titulo?.titulo)throw new Error();
      const {data:vinculo,error:eVinculo}=await sb.rpc('drive_galeria_vincular_pasta',{...args,p_pasta:await drive.reserveId()});
      if(eVinculo||typeof vinculo!=='string')throw new Error();
      pasta=await drive.createAlbum(raiz,vinculo,titulo.titulo);
    } else {
      // If a previous request reserved the folder and failed before creation, repair it.
      try{await drive.requirePrivateFolder(pasta,raiz);}
      catch(e){
        if(!(e instanceof Error)||!('status' in e)||e.status!==404)throw e;
        const {data}=await sb.from('galerias').select('titulo').eq('id',galeria).single();
        if(!data?.titulo)throw e;
        await drive.createAlbum(raiz,pasta,data.titulo);
      }
    }
    const item=crypto.randomUUID();
    const id=await drive.reserveId();
    const ext=(f:File)=>f.type==='image/webp'?'webp':'jpg';
    const caminhoMini=`${galeria}/mini/${item}.${ext(mini)}`;
    const caminhoPrevia=`${galeria}/previa/${item}.${ext(previa)}`;
    const {error:diario}=await sb.rpc('drive_galeria_registrar_envio',{
      ...args,p_item:item,p_arquivo:id,p_pasta:pasta,p_mini:caminhoMini,p_previa:caminhoPrevia,
    });
    if(diario)throw new Error();
    const sessaoUpload=await drive.startUpload(raiz,pasta,id,nome,arquivo.type,arquivo.size);
    const PARTE=4*MB;
    let offset=0;
    while(offset<arquivo.size){
      const parte=new Uint8Array(await arquivo.slice(offset,offset+PARTE).arrayBuffer());
      const r=await drive.writeChunk(sessaoUpload,offset,arquivo.size,parte);
      if(r.done){
        if(offset+parte.byteLength!==arquivo.size||r.file.id!==id)throw new Error();
        offset=arquivo.size;
      }else{
        if(r.offset<=offset)throw new Error();
        offset=r.offset;
      }
    }
    // Verify it's the exact original, unrecompressed and in this album's private folder.
    const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',await arquivo.arrayBuffer()));
    const sha=Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('');
    await drive.confirmUpload(id,pasta,arquivo.size,sha,arquivo.type);
    for(const [caminho,f] of [[caminhoMini,mini],[caminhoPrevia,previa]] as const){
      const {error}=await bucket.upload(caminho,f,{contentType:f.type,upsert:false});
      if(error)throw new Error();
    }
    const {data:pronto,error:eItem}=await sb.rpc('drive_galeria_concluir_envio',{
      ...args,p_item:item,p_nome:nome,p_mime:arquivo.type,p_bytes:arquivo.size,
      p_largura:largura,p_altura:altura,
    });
    if(eItem||pronto!==item)throw new Error();
    return send({id:item});
  }catch{
    // The private ledger is intentionally retained on a partial failure for reconciliation.
    return send({erro:'Não consegui confirmar a operação no Drive privado. A foto não foi marcada como entregue.'},502);
  }
});
