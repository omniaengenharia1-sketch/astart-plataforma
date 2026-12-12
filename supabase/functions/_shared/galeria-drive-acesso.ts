/**
 * Apenas o servidor cria estes bilhetes depois de abrir o álbum por sessão ou
 * link. O servidor que entrega bytes TEM de conferir também o estado atual
 * de álbum/item/link e da opção de baixar; a assinatura não substitui isso.
 */
export type MediaGrant = {
  galeria: string;
  item: string;
  permissao: 'ver' | 'baixar';
  vinculo: 'link' | 'sessao';
  // Identificador da linha do link ou da sessão autorizada, nunca o token bruto.
  autorizacao: string;
  exp: number;
};

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const encoder=new TextEncoder();
const decoder=new TextDecoder('utf-8',{fatal:true});
// O download pode ser iniciado depois do começo de um ZIP grande.
// Cada arquivo revalida a sessão/link e a opção de baixar no banco.
export const SEGUNDOS_DRIVE_PREVIA=15*60;
export const SEGUNDOS_DRIVE_DOWNLOAD=6*60*60;
const b64=(a:Uint8Array)=>btoa(String.fromCharCode(...a)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const from64=(s:string)=>{
  if(!/^[A-Za-z0-9_-]+$/.test(s)) throw new Error('codificação inválida');
  const b=Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
  if(b64(b)!==s)throw new Error('codificação inválida');
  return b;
};
function valid(g:unknown,now:number):g is MediaGrant {
  if(!g||typeof g!=='object')return false;
  const x=g as Partial<MediaGrant>;
  return ['galeria','item','autorizacao'].every(c=>{
    const v=x[c as 'galeria'|'item'|'autorizacao'];return typeof v==='string'&&UUID.test(v);
  })&&['ver','baixar'].includes(x.permissao??'')&&['link','sessao'].includes(x.vinculo??'')&&
    Number.isSafeInteger(x.exp)&&x.exp!>now&&x.exp!<=now+(x.permissao==='baixar'?SEGUNDOS_DRIVE_DOWNLOAD:SEGUNDOS_DRIVE_PREVIA);
}

export async function mediaGrants(secret:Uint8Array<ArrayBuffer>){
  if(secret.byteLength<32)throw new Error('A assinatura de mídia precisa de um segredo exclusivo.');
  const key=await crypto.subtle.importKey('raw',secret,{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
  const now=()=>Math.floor(Date.now()/1000);
  async function sign(grant:MediaGrant,t=now()) {
    if(!valid(grant,t))throw new Error('Dados inválidos para a autorização de mídia.');
    const {galeria,item,permissao,vinculo,autorizacao,exp}=grant;
    const payload=b64(encoder.encode(JSON.stringify({galeria,item,permissao,vinculo,autorizacao,exp})));
    const signature=await crypto.subtle.sign('HMAC',key,encoder.encode('astart-drive.v1.'+payload));
    return payload+'.'+b64(new Uint8Array(signature));
  }
  async function verify(ticket:string,t=now()):Promise<MediaGrant|null> {
    if(typeof ticket!=='string'||ticket.length>900)return null;
    const parts=ticket.split('.');
    if(parts.length!==2)return null;
    const [payload,signature]=parts;
    try{
      const bytes=from64(signature);
      if(bytes.byteLength!==32 || !await crypto.subtle.verify('HMAC',key,bytes,encoder.encode('astart-drive.v1.'+payload)))
        return null;
      const grant:unknown=JSON.parse(decoder.decode(from64(payload)));
      return valid(grant,t)?grant:null;
    }catch{return null;}
  }
  return {sign,verify};
}

export function downloadHeaders(headers:Headers,filename:string, download:boolean){
  const out=new Headers(headers);
  const normalized=Array.from(filename.toWellFormed().replace(/[\u0000-\u001f\u007f/\\]/g,'_')).slice(0,180).join('')||'original';
  const ascii=normalized.replace(/[^A-Za-z0-9 ._()-]/g,'_');
  const extended=encodeURIComponent(normalized).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
  out.set('Content-Disposition',`${download?'attachment':'inline'}; filename="${ascii}"; filename*=UTF-8''${extended}`);
  out.set('Cache-Control','private, no-store');
  out.set('X-Content-Type-Options','nosniff');
  out.set('Referrer-Policy','no-referrer');
  out.set('Content-Security-Policy',"default-src 'none'; sandbox");
  return out;
}
