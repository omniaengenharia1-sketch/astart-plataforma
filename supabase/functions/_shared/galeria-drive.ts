/** Transporte de originais do Drive, só no servidor. Não é um endpoint. */
const API = 'https://www.googleapis.com';
const OAUTH = 'https://oauth2.googleapis.com/token';
const MIME_FOLDER = 'application/vnd.google-apps.folder';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const CHUNK = 256 * 1024;
const MAX_CHUNK = 8 * 1024 * 1024;
const ID = /^[A-Za-z0-9_-]{8,128}$/;

export class DriveError extends Error {
  readonly status?: number;
  constructor(message: string, status?: number) { super(message); this.status = status; }
}

export function driveId(value: string): string {
  if (!ID.test(value)) throw new DriveError('Identificador de armazenamento inválido.');
  return value;
}

function activeFolderId(value: string | null): string {
  if (!value) throw new DriveError('A sessão de upload não foi criada.');
  const url = new URL(value);
  if (url.origin !== API || url.username || url.password ||
      url.pathname !== '/upload/drive/v3/files' ||
      url.hash || !url.searchParams.get('upload_id')) {
    throw new DriveError('O Drive retornou uma sessão de upload inválida.');
  }
  return url.href;
}

function bytesSize(n: number) {
  if (!Number.isSafeInteger(n) || n <= 0) throw new DriveError('Tamanho do arquivo inválido.');
  return String(n);
}

type DriveConfig = {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  fetcher?: typeof fetch;
  now?: () => number;
};
type GoogleFile = {
  id: string;
  parents?: string[];
  trashed?: boolean;
  mimeType?: string;
  inheritedPermissionsDisabled?: boolean;
  capabilities?: { canAddChildren?: boolean };
  size?: string;
  sha256Checksum?: string;
};

export function driveStorage({clientId,clientSecret,refreshToken,fetcher=fetch,now=Date.now}:DriveConfig) {
  if (![clientId, clientSecret, refreshToken].every(x=>typeof x==='string'&&x.trim()!==''))
    throw new DriveError('O Google Drive da Astart ainda não está autorizado.');

  let cached: {token:string;until:number} | undefined;
  let refreshing: Promise<string> | undefined;

  async function renew() {
    const response = await fetcher(OAUTH, {
      method:'POST',
      headers:{'Content-Type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({client_id:clientId,client_secret:clientSecret,refresh_token:refreshToken,grant_type:'refresh_token'}),
      cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new DriveError('A autorização do Google Drive precisa ser conferida.',response.status);
    const result = await response.json();
    if (typeof result.access_token!=='string' || !result.access_token || !Number.isFinite(result.expires_in) ||
        result.expires_in<=0 || (typeof result.scope==='string' &&
          (result.scope.split(/\s+/).filter((x:string)=>x.startsWith('https://www.googleapis.com/auth/drive')).some((x:string)=>x!==SCOPE)
           || !result.scope.split(/\s+/).includes(SCOPE)))) {
      throw new DriveError('O Google não retornou uma autorização válida para o armazenamento.');
    }
    cached = {token:result.access_token,until:now()+Math.max(0,result.expires_in-60)*1000};
    return cached.token;
  }

  async function token() {
    if (cached && cached.until>now()) return cached.token;
    if (!refreshing) refreshing=renew().finally(()=>{refreshing=undefined;});
    return refreshing;
  }

  async function request(url: URL, options: RequestInit = {}, extra: number[] = []) {
    if (url.origin !== API) throw new DriveError('Destino do Drive inválido.');
    const current = await token();
    async function send(access: string) {
      const headers = new Headers(options.headers);
      headers.set('Authorization','Bearer '+access);
      return fetcher(url,{...options,headers,redirect:extra.includes(308)?'manual':'error',signal:options.signal??AbortSignal.timeout(30_000)});
    }
    let r=await send(current);
    // Não repita um POST com corpo incerto. GET pode renovar em segurança.
    if(r.status===401 && (!options.method || options.method==='GET')){
      await r.body?.cancel();
      if(cached?.token===current)cached=undefined;
      r=await send(await token());
    }
    if(!r.ok && !extra.includes(r.status)){
      await r.body?.cancel();
      throw new DriveError('O Google Drive recusou o pedido.',r.status);
    }
    return r;
  }

  const url = (path:string,params:Record<string,string>={}) => {
    const u=new URL(path,API);
    u.search=new URLSearchParams(params).toString();
    return u;
  };
  const meta = async (id:string,fields:string):Promise<GoogleFile> =>
    (await request(url('/drive/v3/files/'+driveId(id),{fields}))).json();
  const fileFields='id,parents,trashed,mimeType,inheritedPermissionsDisabled,capabilities(canAddChildren)';

  async function requirePrivateFolder(folderId:string, rootId?:string) {
    const f=await meta(folderId,fileFields);
    if(f.id!==folderId || f.trashed!==false || f.mimeType!==MIME_FOLDER ||
       f.capabilities?.canAddChildren!==true || (rootId ? !f.parents?.includes(rootId) : f.inheritedPermissionsDisabled!==true))
      throw new DriveError('A pasta do Drive não está pronta para receber originais de clientes.');
    let pageToken='';
    const seen=new Set<string>();
    do{
      const params:Record<string,string>={fields:'nextPageToken,permissions(type,view,deleted)',pageSize:'100',includePermissionsForView:'published'};
      if(pageToken){
        if(seen.has(pageToken)) throw new DriveError('Não consegui conferir todas as permissões.');
        params.pageToken=pageToken;seen.add(pageToken);
      }
      const p=await (await request(url('/drive/v3/files/'+folderId+'/permissions',params))).json();
      if(!Array.isArray(p.permissions)||p.permissions.some((x:{type:string;view?:string;deleted?:boolean})=>
        !x.deleted&&['anyone','domain'].includes(x.type)&&x.view!=='metadata'))
        throw new DriveError('O destino permite acesso público ou não pôde ser verificado.');
      pageToken=typeof p.nextPageToken==='string'?p.nextPageToken:'';
    }while(pageToken);
    return f;
  }

  async function driveAccount() {
    const about=await (await request(url('/drive/v3/about',{fields:'user(emailAddress)'}))).json();
    if(typeof about?.user?.emailAddress!=='string') throw new DriveError('Conta do Drive não identificada.');
    return about.user.emailAddress.trim().toLowerCase();
  }

  async function reserveId() {
    const j=await (await request(url('/drive/v3/files/generateIds',{count:'1',space:'drive'}))).json();
    return driveId(j.ids?.[0]??'');
  }

  /** O chamador grava folderId na galeria antes deste método, para reconciliar repetição. */
  async function createAlbum(rootId:string,folderId:string,title:string) {
    await requirePrivateFolder(rootId);
    const name=title.trim().slice(0,180);
    if(!name) throw new DriveError('O álbum precisa de um nome.');
    try{
      await request(url('/drive/v3/files',{fields:'id'}),{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({id:driveId(folderId),name,mimeType:MIME_FOLDER,parents:[driveId(rootId)]}),
      });
    }catch(e){
      if(!(e instanceof DriveError)||e.status!==409)throw e;
    }
    await requirePrivateFolder(folderId,rootId);
    return folderId;
  }

  /** A URL da sessão é uma credencial: guarde no servidor, nunca coloque na resposta ao navegador. */
  async function startUpload(rootId:string,albumFolderId:string,fileId:string,name:string,mime:string,size:number) {
    await requirePrivateFolder(rootId);
    await requirePrivateFolder(albumFolderId,rootId);
    if(!/^(image\/(jpeg|png|webp|avif|heic|heif|gif)|video\/(mp4|quicktime|webm))$/.test(mime))
      throw new DriveError('Formato não aceito para o piloto do Drive.');
    const filename=name.trim().slice(0,180);
    if(!filename || /[\r\n]/.test(filename))throw new DriveError('Nome de arquivo inválido.');
    const r=await request(url('/upload/drive/v3/files',{uploadType:'resumable',fields:'id,parents,size,sha256Checksum'}),{
      method:'POST',headers:{'Content-Type':'application/json','X-Upload-Content-Type':mime,'X-Upload-Content-Length':bytesSize(size)},
      body:JSON.stringify({id:driveId(fileId),name:filename,mimeType:mime,parents:[driveId(albumFolderId)]}),
    });
    const location=r.headers.get('Location');
    await r.body?.cancel();
    return activeFolderId(location);
  }

  async function writeChunk(session:string,offset:number,total:number,body:Uint8Array<ArrayBuffer>) {
    if(!Number.isSafeInteger(offset)||offset<0||offset%CHUNK!==0||!body.byteLength||body.byteLength>MAX_CHUNK||
       offset+body.byteLength>total||(offset+body.byteLength<total&&body.byteLength%CHUNK!==0))
      throw new DriveError('Parte do arquivo fora do tamanho esperado.');
    const stream=await request(new URL(activeFolderId(session)),{
      // O Drive usa 308 para confirmar partes; leia Range sem seguir Location.
      method:'PUT',body,headers:{'Content-Type':'application/octet-stream','Content-Range':`bytes ${offset}-${offset+body.byteLength-1}/${bytesSize(total)}`},
    },[308]);
    if(stream.status===308){
      const sent=stream.headers.get('Range');
      await stream.body?.cancel();
      const m=sent?.match(/^bytes=0-(\d+)$/);
      const pos=m?Number(m[1])+1:0;
      if(!Number.isSafeInteger(pos)||pos<offset||pos>offset+body.byteLength||pos>=total||pos%CHUNK!==0)
        throw new DriveError('O Drive retornou uma posição inválida para continuar o upload.');
      return {done:false as const,offset:pos};
    }
    return {done:true as const,file:await stream.json() as GoogleFile};
  }

  async function confirmUpload(fileId:string,folderId:string,size:number,sha256?:string,mime?:string) {
    const f=await meta(fileId,'id,parents,size,trashed,sha256Checksum,mimeType');
    if(f.id!==fileId||f.trashed!==false||!f.parents?.includes(folderId)||f.size!==bytesSize(size)||
       (sha256!==undefined&&f.sha256Checksum!==sha256)||(mime!==undefined&&f.mimeType!==mime))
      throw new DriveError('Não consegui confirmar o original no destino do Drive.');
    return f;
  }

  /** O chamador resolve o ID no banco e verifica a autorização da galeria ANTES de chegar aqui. */
  async function readOriginal(fileId:string,range?:string,signal?:AbortSignal) {
    if(range&&(!/^bytes=(?:\d{1,16}-\d{0,16}|-\d{1,16})$/.test(range)))
      throw new DriveError('Intervalo de download inválido.',416);
    const r=await request(url('/drive/v3/files/'+driveId(fileId),{alt:'media'}),{
      signal,headers:range?{Range:range}:{},
    },[416]);
    const headers=new Headers({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
    for(const name of ['Content-Type','Content-Length','Content-Range','Accept-Ranges']){
      const value=r.headers.get(name);if(value)headers.set(name,value);
    }
    return new Response(r.body,{status:r.status,headers});
  }
  return {driveAccount,requirePrivateFolder,reserveId,createAlbum,startUpload,writeChunk,confirmUpload,readOriginal};
}
