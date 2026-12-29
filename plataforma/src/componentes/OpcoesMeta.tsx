import { useEffect,useId,useRef,useState } from 'react';
import { Campo,Entrada } from './Campo';
import { Botao } from './Botao';
import { midiasDaPeca } from '../dados/pecaMidia';
import { lerOpcoesMeta,salvarOpcoesMeta,urlCapa,type OpcoesMeta as Dados } from '../dados/opcoesMeta';
import { validarOpcoesMeta } from '../../../supabase/functions/_shared/meta/opcoes.ts';
import type { TipoPeca } from '../dados/tipos';

export function OpcoesMeta({postId,clienteId,tipo,travado=false,aoPendente}:{postId:string;clienteId:string;tipo:TipoPeca;travado?:boolean;aoPendente?:(v:boolean)=>void}){
 const uid=useId(), ref=useRef<HTMLVideoElement>(null);
 const [o,setO]=useState<Dados>({}), [file,setFile]=useState<File>(), [preview,setPreview]=useState<string|null>(null);
 const [video,setVideo]=useState<string|null>(null),[erro,setErro]=useState(''),[salvo,setSalvo]=useState(false),[ocupado,setOcupado]=useState(false),[carregado,setCarregado]=useState(false);
 const [pessoas,setPessoas]=useState(''),[colab,setColab]=useState('');
 const [origem,setOrigem]=useState<'auto'|'imagem'|'quadro'>('auto');
 useEffect(()=>{let vivo=true;
  void lerOpcoesMeta(postId).then(async d=>{
   if(!vivo)return;setO(d);setOrigem(d.capa_caminho?'imagem':d.quadro_ms!==undefined?'quadro':'auto');
   setColab(d.colaboradores?.join(' ')??'');
   setPessoas(d.pessoas?.map(p=>p.username+(p.x!==undefined?` ${p.x} ${p.y}`:'')).join('\n')??'');
   setCarregado(true);if(d.capa_caminho){const url=await urlCapa(d.capa_caminho);if(vivo)setPreview(url);}
  }).catch(e=>{if(vivo)setErro(String(e));});
  return()=>{vivo=false;}
 },[postId]);
 useEffect(()=>{if(!file)return;const u=URL.createObjectURL(file);setPreview(u);return()=>URL.revokeObjectURL(u)},[file]);
 function alterar(){setSalvo(false);aoPendente?.(true)}
 function mudar<K extends keyof Dados>(k:K,v:Dados[K]){alterar();setO(a=>{const d={...a};if(v===undefined||v==='')delete d[k];else d[k]=v;return d;});}
 async function carregarVideo(){try{const midias=await midiasDaPeca(postId);setVideo(midias.find(m=>m.mime.startsWith('video/'))?.url??null);}catch(e){setErro(String(e));}}
 async function salvar(){
  setErro('');setOcupado(true);alterar();
  try{
   const dados={...o};
   if(tipo==='reel'){
    if(origem!=='imagem')delete dados.capa_caminho;
    if(origem!=='quadro')delete dados.quadro_ms;
    if(origem==='imagem'&&!file&&!dados.capa_caminho)throw Error('Selecione o arquivo de capa.');
    if(origem==='quadro' && dados.quadro_ms===undefined)throw Error('Escolha um quadro do vídeo.');
    if(origem==='imagem'&&file) delete dados.capa_caminho;
   }
   const nomes=colab.trim().split(/[\s,]+/).filter(Boolean).map(s=>s.replace(/^@/,''));
   if(nomes.length)dados.colaboradores=nomes;else delete dados.colaboradores;
   const linhas=pessoas.trim().split('\n').filter(s=>s.trim());
   if(linhas.length)dados.pessoas=linhas.map(l=>{const [username,x,y,...resto]=l.trim().split(/\s+/);if(!username||resto.length)throw Error('Uma marcação por linha: @perfil x y.');return {username:username.replace(/^@/,''),...(x!==undefined?{x:Number(x),y:Number(y)}:{})};});else delete dados.pessoas;
   validarOpcoesMeta(tipo,dados);
   await salvarOpcoesMeta(postId,clienteId,dados,origem==='imagem'?file:undefined);
   const atual=await lerOpcoesMeta(postId);setO(atual);setFile(undefined);
   if(atual.capa_caminho)setPreview(await urlCapa(atual.capa_caminho));
   setSalvo(true);aoPendente?.(false);
  }catch(e){setErro(e instanceof Error?e.message:String(e))}finally{setOcupado(false)}
 }
 return <details className="rounded-[var(--raio-p)] border border-linha px-3 py-3">
 <summary className="cursor-pointer text-sm font-semibold">Configurações avançadas do Instagram</summary>
 <p className="legenda mt-2">Opcionais. Salve antes de agendar. Cada recurso depende da conta e da elegibilidade na Meta.</p>
 <fieldset className="mt-3 grid gap-3" disabled={travado||ocupado||!carregado}>
 {tipo==='reel'&&<>
 <Campo id={uid+'-origem'} rotulo="Capa do Reel"><select id={uid+'-origem'} value={origem} onChange={e=>{setOrigem(e.target.value as typeof origem);alterar();if(e.target.value==='quadro')void carregarVideo()}} className="w-full rounded border border-linha bg-superficie p-2"><option value="auto">Capa automática</option><option value="imagem">Enviar imagem</option><option value="quadro">Escolher quadro do vídeo</option></select></Campo>
 {origem==='imagem'&&<><Campo id={uid+'-capa'} rotulo="Imagem da capa" dica="JPG, até 8 MB, preferencialmente 9:16."><input id={uid+'-capa'} type="file" accept="image/*" onChange={e=>{setFile(e.target.files?.[0]);alterar()}}/></Campo>
 {preview&&<div className="grid grid-cols-2 gap-2"><div><p className="legenda">Aba de Reels</p><img className="w-full aspect-[9/16] object-cover rounded" src={preview} alt="Prévia vertical da capa"/></div><div><p className="legenda">Feed (recorte central)</p><img className="w-full aspect-square object-cover rounded" src={preview} alt="Prévia quadrada da capa"/></div></div>}</>}
 {origem==='quadro'&&<><Botao type="button" tamanho="pequeno" onClick={()=>void carregarVideo()}>Carregar vídeo anexado</Botao>
 {video&&<video ref={ref} src={video} controls playsInline className="w-full max-h-60" />}
 {video&&<Botao type="button" tamanho="pequeno" onClick={()=>mudar('quadro_ms',Math.round((ref.current?.currentTime??0)*1000))}>Usar quadro atual</Botao>}
 {o.quadro_ms!==undefined&&<p className="legenda">Quadro escolhido: {o.quadro_ms/1000}s</p>}</>}
 <label className="flex gap-2 text-sm"><input type="checkbox" checked={o.feed!==false} onChange={e=>mudar('feed',e.target.checked)}/> Mostrar também no feed</label>
 <Campo id={uid+'-audio'} rotulo="Nome do áudio original" dica="Não seleciona músicas do catálogo."><Entrada id={uid+'-audio'} maxLength={100} value={o.audio_nome??''} onChange={e=>mudar('audio_nome',e.target.value)}/></Campo>
 </>}
 {tipo==='imagem'&&<Campo id={uid+'-alt'} rotulo="Texto alternativo (acessibilidade)"><textarea id={uid+'-alt'} rows={3} maxLength={1000} className="w-full rounded border border-linha bg-superficie p-2" value={o.alt_text??''} onChange={e=>mudar('alt_text',e.target.value)}/></Campo>}
 {tipo!=='story'&&<>
 <Campo id={uid+'-colab'} rotulo="Colaboradores" dica="Até 3 perfis públicos, separados por espaço. O convite depende da aceitação."><Entrada id={uid+'-colab'} value={colab} onChange={e=>{setColab(e.target.value);alterar()}}/></Campo>
 <Campo id={uid+'-local'} rotulo="Localização" dica="ID da Página de localização no Facebook. Não é uma figurinha."><Entrada id={uid+'-local'} inputMode="numeric" value={o.local_id??''} onChange={e=>mudar('local_id',e.target.value)}/></Campo>
 </>}
 {tipo!=='carrossel'&&<Campo id={uid+'-pessoas'} rotulo={tipo==='story'?'Menções sem figurinha':'Marcar pessoas'} dica={tipo==='imagem'?'Uma por linha: @perfil x y (posição entre 0 e 1).':'Um @perfil por linha.'}><textarea id={uid+'-pessoas'} rows={3} className="w-full rounded border border-linha bg-superficie p-2" value={pessoas} onChange={e=>{setPessoas(e.target.value);alterar()}}/></Campo>}
 <p className="legenda">Produtos e parceria paga dependem de permissões e catálogo. Reel de teste, declaração de IA, enquetes na legenda e convite para comentar precisam de validação da versão e da conta; aparecem abaixo como não liberados. Figurinhas interativas e catálogo musical são finalizados no Instagram.</p>
 <div className="rounded border border-linha p-2 text-sm" aria-label="Recursos Meta que ainda precisam de validação">
   {tipo!=='story' && <p className="legenda">Ainda não liberados: produtos do catálogo, enquete na legenda e convite a comentários.</p>}
   {tipo==='reel' && <p className="legenda">Reel de teste: depende da elegibilidade da conta.</p>}
   <p className="legenda">Parceria paga, patrocinador e identificação de IA: aguardam validação do acesso.</p>
 </div>
 <Botao type="button" tamanho="pequeno" onClick={()=>void salvar()}> {ocupado?'Salvando…':'Salvar opções do Instagram'}</Botao>
 </fieldset>{erro&&<p role="alert" className="text-pink-texto text-sm mt-2">{erro}</p>}{salvo&&<p role="status" className="legenda mt-2">Opções salvas.</p>}
 </details>;
}
