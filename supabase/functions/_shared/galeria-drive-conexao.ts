/** A autorização do Google só é entregue à sessão ativa da direção. */
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
type Dependencies = {
  appOrigin:string;
  activeSession(bearer:string):Promise<string|null>;
  begin(session:string):Promise<string>;
  authorizeAndSave(session:string,state:string,code:string):Promise<void>;
};

export function serveDriveConnection(d:Dependencies) {
  const app=new URL(d.appOrigin);
  if(app.origin!==d.appOrigin||app.protocol!=='https:'||app.username||app.password)
    throw new Error('Origem da Astart inválida.');
  return async (req:Request):Promise<Response>=>{
    const sameOrigin=req.headers.get('Origin')===app.origin;
    const headers=new Headers({'Cache-Control':'no-store','Referrer-Policy':'no-referrer',
      'Content-Type':'application/json; charset=utf-8','X-Content-Type-Options':'nosniff','Vary':'Origin'});
    const send=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers});
    if(!sameOrigin) return send({erro:'Origem não autorizada.'},403);
    headers.set('Access-Control-Allow-Origin',app.origin);
    headers.set('Access-Control-Allow-Methods','POST, OPTIONS');
    headers.set('Access-Control-Allow-Headers','authorization, apikey, content-type, x-client-info');
    if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
    if(req.method!=='POST')return send({erro:'Use POST.'},405);
    const bearer=req.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9._-]{30,8192})$/i)?.[1];
    if(!bearer)return send({erro:'Reabra sua sessão na Astart.'},401);
    try{
      const session=await d.activeSession(bearer);
      if(!session||!UUID.test(session))return send({erro:'Reabra sua sessão na Astart.'},401);
      if(!req.body||!req.headers.get('Content-Type')?.toLowerCase().startsWith('application/json'))
        return send({erro:'Pedido inválido.'},400);
      let size=0, value='';
      const decoder=new TextDecoder('utf-8',{fatal:true});
      const reader=req.body.getReader();
      try{
        for(;;){
          const chunk=await reader.read();
          if(chunk.done)break;
          size+=chunk.value.byteLength;
          if(size>8192){
            await reader.cancel();
            return send({erro:'Pedido muito grande.'},413);
          }
          value+=decoder.decode(chunk.value,{stream:true});
        }
        value+=decoder.decode();
      } finally { reader.releaseLock(); }
      let body:unknown;
      try{body=JSON.parse(value);}catch{return send({erro:'Pedido inválido.'},400);}
      if(!body||typeof body!=='object'||Array.isArray(body))return send({erro:'Pedido inválido.'},400);
      const input=body as Record<string,unknown>;
      if(input.acao==='iniciar') return send({url:await d.begin(session)});
      if(input.acao==='confirmar'&&typeof input.estado==='string'&&typeof input.codigo==='string'){
        await d.authorizeAndSave(session,input.estado,input.codigo);
        return send({conectado:true});
      }
      return send({erro:'Pedido inválido.'},400);
    }catch{
      // Não registrar código, refresh token, identificador da pasta ou corpo de resposta.
      return send({erro:'Não consegui confirmar a conexão privada. Confira a permissão da pasta e tente novamente.'},409);
    }
  };
}

/** Ler session_id somente de um token cuja identidade acabou de ser verificada no Auth. */
export function verifiedSessionClaim(token:string,verifiedSubject:string):string|null {
  try{
    const p=token.split('.');
    if(p.length!==3)return null;
    const raw=Uint8Array.from(atob(p[1].replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
    const j=JSON.parse(new TextDecoder().decode(raw));
    return j.sub===verifiedSubject&&j.role==='authenticated'&&typeof j.session_id==='string'&&UUID.test(j.session_id)
      ? j.session_id : null;
  }catch{return null;}
}

/** Don't replace a working connection until the new grant has passed both checks. */
export async function confirmDriveGrant(d:{
  exchange():Promise<{refreshToken:string}>;
  refreshAndCheck(refreshToken:string):Promise<void>;
  encrypt(refreshToken:string):Promise<string>;
  save(encrypted:string):Promise<void>;
}) {
  const {refreshToken}=await d.exchange();
  await d.refreshAndCheck(refreshToken);
  await d.save(await d.encrypt(refreshToken));
}
