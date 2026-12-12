/** Verified Drive originals served through the platform, never by a redirect to Drive. */
import { downloadHeaders, type MediaGrant } from './galeria-drive-acesso.ts';
import { DriveError } from './galeria-drive.ts';
const SUPPORTED = new Set(['image/jpeg','image/png','image/webp','image/avif','image/heic','image/heif']);
const CONTROL = /^bytes=(?:\d{1,16}-\d{0,16}|-\d{1,16})$/;
type Original = { arquivo_id:string; pasta_id:string; nome:string; mime:string; bytes:number };
type Dependencies = {
  verify(ticket:string):Promise<MediaGrant|null>;
  /** SQL resolver rechecks active album, item, link or session, and download permissions. */
  resolve(grant:MediaGrant):Promise<Original|null>;
  read(id:string,range:string|undefined,signal:AbortSignal):Promise<Response>;
  headers(req:Request):HeadersInit;
};
export function serveDriveOriginal(deps:Dependencies) {
  return async (req:Request,ticket:string):Promise<Response> => {
    const headers=new Headers(deps.headers(req));
    headers.set('Cache-Control','private, no-store');
    headers.set('Referrer-Policy','no-referrer');
    headers.set('X-Content-Type-Options','nosniff');
    const no=(message:string,status:number)=>new Response(message,{status,headers});
    if(req.method!=='GET') return no('Use GET.',405);
    try {
      const grant=await deps.verify(ticket);
      if(!grant) return no('Original indisponível.',404);
      const f=await deps.resolve(grant);
      if(!f||!SUPPORTED.has(f.mime)||!Number.isSafeInteger(f.bytes)||f.bytes<=0)
        return no('Original indisponível.',404);
      const range=req.headers.get('Range')??undefined;
      if(range&&!CONTROL.test(range)) return no('Intervalo inválido.',416);
      const origin=await deps.read(f.arquivo_id,range,req.signal);
      if(origin.status===416) {
        await origin.body?.cancel();
        headers.set('Content-Range','bytes */'+f.bytes);
        return no('Intervalo não disponível.',416);
      }
      const length=Number(origin.headers.get('Content-Length'));
      if(origin.status!==200&&origin.status!==206 || !origin.body || !Number.isSafeInteger(length)||length<=0||
          (origin.status===200 && length!==f.bytes) || (origin.status===206 && !range)) {
        await origin.body?.cancel(); return no('Não foi possível entregar o original.',502);
      }
      if(origin.status===206) {
        const part=origin.headers.get('Content-Range')?.match(/^bytes (\d+)-(\d+)\/(\d+)$/);
        if(!part || Number(part[3])!==f.bytes || Number(part[2])-Number(part[1])+1!==length ||
           Number(part[1])<0||Number(part[2])>=f.bytes){
          await origin.body.cancel();return no('Não foi possível entregar o original.',502);
        }
        headers.set('Content-Range',part[0]);
      }
      headers.set('Accept-Ranges','bytes');
      headers.set('Content-Type',f.mime);
      headers.set('Content-Length',String(length));
      headers.set('Access-Control-Expose-Headers','Content-Disposition, Content-Length, Content-Range, Accept-Ranges');
      return new Response(origin.body,{status:origin.status,headers:downloadHeaders(headers,f.nome,grant.permissao==='baixar')});
    }catch(err){
      return no('Original indisponível no momento.',err instanceof DriveError && err.status===404 ? 404:502);
    }
  };
}
