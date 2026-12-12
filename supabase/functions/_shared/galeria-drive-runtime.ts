import type {SupabaseClient} from 'jsr:@supabase/supabase-js@2';
import {driveStorage, driveId} from './galeria-drive.ts';
import {driveCredentialBox} from './galeria-drive-oauth.ts';
import {mediaGrants, SEGUNDOS_DRIVE_DOWNLOAD, SEGUNDOS_DRIVE_PREVIA, type MediaGrant} from './galeria-drive-acesso.ts';
import {verifiedSessionClaim} from './galeria-drive-conexao.ts';

export const ehDrive = (c:string) => /^[0-9a-f-]{36}\/drive\/[0-9a-f-]{36}$/.test(c);
export const uuid = (v:unknown):v is string => typeof v==='string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v);
export const envDrive = (k:string) => {
  const v=Deno.env.get(k)?.trim();
  if(!v)throw new Error('Drive não configurado.');
  return v;
};
export async function sessaoDrive(sb:SupabaseClient,req:Request) {
  const bearer=req.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9._-]{30,8192})$/i)?.[1];
  if(!bearer)return null;
  const {data,error}=await sb.auth.getUser(bearer);
  return error||!data.user ? null : verifiedSessionClaim(bearer,data.user.id);
}
export async function abrirDrive(sb:SupabaseClient) {
  const clientId=envDrive('DRIVE_OAUTH_CLIENT_ID'),clientSecret=envDrive('DRIVE_OAUTH_CLIENT_SECRET');
  const raiz=driveId(envDrive('DRIVE_OAUTH_ROOT_ID'));
  const {data,error}=await sb.rpc('drive_oauth_ler').maybeSingle<{raiz:string;token_cifrado:string}>();
  if(error||data?.raiz!==raiz)throw new Error('Drive privado ainda não autorizado.');
  const box=await driveCredentialBox(envDrive('DRIVE_OAUTH_ENCRYPTION_KEY'),new URL(envDrive('SUPABASE_URL')).host+':'+clientId);
  return {raiz, drive:driveStorage({clientId,clientSecret,refreshToken:await box.open(data.token_cifrado)})};
}
let assinador:ReturnType<typeof mediaGrants>|undefined;
export function bilhetesDrive(){
  return assinador ??= mediaGrants(Uint8Array.from(atob(envDrive('DRIVE_MEDIA_SIGNING_KEY').replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0)));
}
export async function urlDrive(g:Omit<MediaGrant,'exp'>){
  const bilhete=await (await bilhetesDrive()).sign({...g,exp:Math.floor(Date.now()/1000)+(g.permissao==='baixar'?SEGUNDOS_DRIVE_DOWNLOAD:SEGUNDOS_DRIVE_PREVIA)});
  const u=new URL('/functions/v1/galeria-drive-arquivo',envDrive('SUPABASE_URL'));
  u.searchParams.set('ticket',bilhete);
  return u.href;
}
export async function urlDriveLink(sb:SupabaseClient, token:string, galeria:string, item:string, baixar:boolean){
  const {data,error}=await sb.rpc('drive_galeria_autorizar_link',{p_token:token,p_galeria:galeria,p_item:item,p_baixar:baixar});
  if(error||!uuid(data))return null;
  return urlDrive({galeria,item,permissao:baixar?'baixar':'ver',vinculo:'link',autorizacao:data});
}
