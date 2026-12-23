import { useEffect, useRef, useState } from 'react';
import { Botao } from './Botao';
import { MidiaDaPecaPainel } from './MidiaDaPeca';
import { Campo, Entrada } from './Campo';
import { RECURSOS_VAZIOS, linkValido, ROTULO_ASSISTIDO, type RecursosAssistidos, type PublicacaoAssistida } from '../dados/assistida';
import { misturarAudio, tipoMp4Disponivel } from '../dados/misturarAudio';
import { midiasDaPeca, subirMidiaDaPeca } from '../dados/pecaMidia';
import { encerrarAssistida, listarAssistidas, programarAssistida } from '../dados/assistida';
import type { MidiaDaPeca, TipoPeca } from '../dados/tipos';

export type ModoPublicacao = 'original'|'trilha'|'assistida';
export function RecursosPublicacao({tipo,modo,setModo,recursos,setRecursos,travado,instagram}:{tipo:TipoPeca;modo:ModoPublicacao;setModo:(m:ModoPublicacao)=>void;recursos:RecursosAssistidos;setRecursos:(r:RecursosAssistidos)=>void;travado:boolean;instagram:boolean}) {
  const atualiza=(chave:keyof RecursosAssistidos,valor:string)=>setRecursos({...recursos,[chave]:valor});
  return <section className="rounded-[var(--raio-p)] border border-linha bg-superficie p-3.5">
    <span className="rotulo-forte">Música e figurinhas</span>
    <fieldset className="mt-2 flex flex-wrap gap-2" disabled={travado}>
      {([['original','Publicação normal'],['trilha','Enviar áudio licenciado'],['assistida','Finalizar no Instagram']] as const).map(([m,label])=>
        <label key={m} className={'flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[13px] '+(modo===m?'border-pink text-pink-texto':'border-linha text-tinta-2')}><input type="radio" name="modo-publicacao" checked={modo===m} disabled={(m==='trilha'&&tipo!=='reel'&&tipo!=='story')||(m==='assistida'&&!instagram)} onChange={()=>{setModo(m);if(m!=='assistida')setRecursos({...RECURSOS_VAZIOS});}} className="accent-[var(--pink)]" />{label}</label>)}
    </fieldset>
    {modo==='trilha'&&<p className="legenda mt-2">Áudio incorporado ao MP4. Grave o vídeo e confira a prévia antes de anexar. Não usa o catálogo do Instagram.</p>}
    {modo==='assistida'&&<fieldset className="mt-3 grid gap-3" disabled={travado}>
      <p className="rounded-[var(--raio-p)] border border-linha bg-alerta-fundo p-3 text-[13px]"><strong>Finalização assistida.</strong> O sistema não publica sozinho. Você recebe um lembrete com os arquivos e instruções para adicionar os recursos no aplicativo do Instagram.</p>
      {tipo==='story'&&<>
        <Campo id="assist-link" rotulo="Link da matéria" dica="URL HTTPS"><Entrada id="assist-link" value={recursos.link} maxLength={2048} onChange={e=>atualiza('link',e.target.value)} /></Campo>
        {!linkValido(recursos.link)&&<p role="alert">Use um link HTTPS válido.</p>}
        {recursos.link.trim()&&<Campo id="assist-texto" rotulo="Texto da figurinha"><Entrada id="assist-texto" maxLength={100} value={recursos.textoLink} onChange={e=>atualiza('textoLink',e.target.value)} /></Campo>}
        <Campo id="assist-mencao" rotulo="Perfis para mencionar"><Entrada id="assist-mencao" maxLength={200} value={recursos.mencao} onChange={e=>atualiza('mencao',e.target.value)} placeholder="@perfil" /></Campo>
        <Campo id="assist-enquete" rotulo="Enquete (pergunta e opções)"><Entrada id="assist-enquete" maxLength={500} value={recursos.enquete} onChange={e=>atualiza('enquete',e.target.value)} /></Campo>
        <Campo id="assist-local" rotulo="Localização"><Entrada id="assist-local" maxLength={200} value={recursos.localizacao} onChange={e=>atualiza('localizacao',e.target.value)} /></Campo>
      </>}
      <Campo id="assist-musica" rotulo="Música do Instagram" dica="nome da faixa e artista; seleção feita no aplicativo"><Entrada id="assist-musica" maxLength={300} value={recursos.musica} onChange={e=>atualiza('musica',e.target.value)} /></Campo>
      {recursos.link.trim()&&<div className="rounded-[var(--raio-p)] border border-linha p-3 text-center"><span className="rounded-full border border-linha bg-superficie-2 px-3 py-1 text-sm">↗ {recursos.textoLink || 'Abrir link'}</span><p className="legenda mt-2">Prévia ilustrativa. A figurinha clicável será inserida no Instagram.</p></div>}
    </fieldset>}
    {!instagram&&<p className="legenda mt-2">Para figurinhas ou música do catálogo, selecione uma única conta Instagram.</p>}
    {modo==='original'&&<p className="legenda mt-2">Envio automático como hoje. Se o vídeo já tem música licenciada, ela é mantida.</p>}
  </section>;
}

export function EditorTrilha({postId,clienteId,tipo,aoMudar}:{postId:string;clienteId:string;tipo:TipoPeca;aoMudar:()=>void}){
  const [video,setVideo]=useState<File|null>(null),[audio,setAudio]=useState<File|null>(null);
  const [volVideo,setVolVideo]=useState(100),[volAudio,setVolAudio]=useState(35),[inicio,setInicio]=useState(0),[licenca,setLicenca]=useState(false);
  const [arquivo,setArquivo]=useState<File|null>(null),[url,setUrl]=useState(''),[erro,setErro]=useState(''),[prog,setProg]=useState<number|null>(null),[enviado,setEnviado]=useState(false),[fase,setFase]=useState('');
  const ctrl=useRef<AbortController|null>(null);
  useEffect(()=>{if(!arquivo){setUrl('');return;} const u=URL.createObjectURL(arquivo);setUrl(u);return()=>URL.revokeObjectURL(u);},[arquivo]);
  useEffect(()=>()=>ctrl.current?.abort(),[]);
  function limpar(){setArquivo(null);setEnviado(false);setErro('');}
  async function renderizar(){if(!video||!audio||!licenca||prog!==null)return;setErro('');setArquivo(null);setProg(0);setFase('Renderizando');const c=new AbortController();ctrl.current=c;try{setArquivo(await misturarAudio(video,audio,{volumeVideo:volVideo,volumeMusica:volAudio,inicioMusica:inicio},setProg,c.signal));}catch(x){setErro(x instanceof Error?x.message:'Falha ao preparar vídeo.');}finally{setProg(null);ctrl.current=null;}}
  async function anexar(){if(!arquivo||prog!==null||!licenca)return;setProg(0);setFase('Enviando');setErro('');try{await subirMidiaDaPeca(postId,clienteId,arquivo,setProg,tipo);setEnviado(true);aoMudar();}catch(x){setErro(x instanceof Error?x.message:'Falha ao anexar.');}finally{setProg(null);}}
  if(enviado)return <p className="text-sm">✓ MP4 com sua trilha anexado. Agora você pode programar a publicação.</p>;
  return <div className="grid gap-3 rounded-[var(--raio-p)] border border-linha p-3">
    <span className="rotulo-forte">Preparar vídeo e música</span>
    <p className="legenda">Processamento local. <a className="underline" href="/audio-core/NOTICE.txt" target="_blank" rel="noopener noreferrer">Licenças do conversor</a>.</p>
    {!tipoMp4Disponivel()&&<p role="alert" className="text-sm">Este navegador não suporta renderização MP4 com áudio. Use outro navegador compatível. Para vídeo já editado, crie uma publicação normal.</p>}
    <fieldset disabled={prog!==null} className="grid gap-3">
      <label className="text-sm">Vídeo original (até 150 MB e 3 min)<input type="file" accept="video/*" className="block w-full" onChange={e=>{setVideo(e.target.files?.[0]??null);limpar();}} /></label>
      <label className="text-sm">Áudio licenciado (até 30 MB)<input type="file" accept="audio/*" className="block w-full" onChange={e=>{setAudio(e.target.files?.[0]??null);limpar();}} /></label>
      <label className="text-sm">Início da música (segundos)<input type="number" min={0} value={inicio} onChange={e=>{setInicio(Number(e.target.value));limpar();}} className="block w-full rounded-lg border border-linha p-2" /></label>
      <label className="text-sm">Volume da música: {volAudio}%<input type="range" min={0} max={100} value={volAudio} onChange={e=>{setVolAudio(Number(e.target.value));limpar();}} className="block w-full accent-[var(--pink)]" /></label>
      <label className="text-sm">Volume do vídeo: {volVideo}%<input type="range" min={0} max={100} value={volVideo} onChange={e=>{setVolVideo(Number(e.target.value));limpar();}} className="block w-full accent-[var(--pink)]" /></label>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={licenca} onChange={e=>setLicenca(e.target.checked)} />Tenho autorização de uso desta faixa nesta publicação.</label>
      <Botao disabled={!video||!audio||!licenca||!tipoMp4Disponivel()} onClick={()=>void renderizar()}>Gerar prévia MP4</Botao>
    </fieldset>
    {prog!==null&&<><p role="status">{fase}: {Math.round(prog*100)}%. Mantenha esta tela aberta.</p>{fase==='Renderizando'&&<Botao onClick={()=>ctrl.current?.abort()}>Cancelar renderização</Botao>}</>}
    {url&&<><video className="max-h-80 w-full" src={url} controls playsInline /><Botao variante="primario" disabled={prog!==null||!licenca} onClick={()=>void anexar()}>Aprovar prévia e anexar</Botao></>}
    {erro&&<p role="alert" className="text-sm">{erro}</p>}
  </div>;
}

export function PainelAssistidas({clienteId,aoMudar,postId}:{clienteId?:string;aoMudar?:()=>void;postId?:string}){
  const [lista,setLista]=useState<PublicacaoAssistida[]>([]),[erro,setErro]=useState(''),[carregando,setCarregando]=useState(true);
  const [midias,setMidias]=useState<Record<string,MidiaDaPeca[]>>({}),[ocupado,setOcupado]=useState<string|null>(null),[recado,setRecado]=useState(''),[datas,setDatas]=useState<Record<string,string>>({});
  async function carregar(){try{const l=await listarAssistidas(clienteId);setLista(l.filter(a=>(!postId||a.id===postId)));setErro('');}catch(x){setErro(x instanceof Error?x.message:'Não consegui ler a fila assistida.');}finally{setCarregando(false);}}
  useEffect(()=>{void carregar();},[clienteId,postId]);
  async function encerrar(id:string,concluida:boolean){if(ocupado)return;setOcupado(id);try{await encerrarAssistida(id,concluida);await carregar();aoMudar?.();}catch(x){setErro(x instanceof Error?x.message:'Não consegui encerrar.');}finally{setOcupado(null);}}
  async function copiar(valor:string,titulo:string){try{await navigator.clipboard.writeText(valor);setRecado(titulo+' copiado.');}catch{setRecado('Selecione e copie o texto exibido abaixo.');}}
  if(carregando)return null;
  if(!lista.length&&!erro)return null;
  return <section className="mt-4 grid gap-3"><div className="rotulo-forte">Finalização no Instagram</div>
    {lista.map(a=><article className="bloco p-4 grid gap-2" key={a.id}>
      <div className="flex flex-wrap items-center justify-between gap-2"><strong>{a.titulo}</strong><span className="rounded-full border border-linha bg-superficie px-3 py-1 text-xs">{ROTULO_ASSISTIDO[a.estado]}</span></div>
      <p className="legenda">{a.clienteNome} · @{a.conta} · {a.quando?new Date(a.quando).toLocaleString('pt-BR'):'sem horário'}</p>
      {a.estado==='rascunho'&&<><MidiaDaPecaPainel peca={{id:a.id,tipo:a.tipo,statusPublicacao:'rascunho'}} clienteId={a.clienteId} equipe aoMudar={()=>{}}/><Campo id={'data-'+a.id} rotulo="Quando finalizar"><Entrada id={'data-'+a.id} type="datetime-local" value={datas[a.id]??''} onChange={e=>setDatas({...datas,[a.id]:e.target.value})}/></Campo><Botao disabled={ocupado!==null||!datas[a.id]} onClick={async()=>{setOcupado(a.id);try{await programarAssistida(a.id,datas[a.id]??'',a.titulo,a.legenda,a.hashtags);await carregar();aoMudar?.();}catch(e){setErro(e instanceof Error?e.message:'Não consegui salvar.');}finally{setOcupado(null);}}}>Programar lembrete</Botao></>}
      {a.link&&<div><strong className="text-sm">{a.textoLink||'Link'}</strong><p className="break-all text-sm">{a.link}</p><Botao tamanho="pequeno" onClick={()=>void copiar(a.link,'Link')}>Copiar link</Botao></div>}
      {a.mencao&&<p className="text-sm">Menções: {a.mencao}</p>}
      {a.enquete&&<p className="text-sm">Enquete: {a.enquete}</p>}
      {a.localizacao&&<p className="text-sm">Localização: {a.localizacao}</p>}
      {a.musica&&<p className="text-sm">Música do Instagram: {a.musica}</p>}
      <p className="whitespace-pre-wrap break-words text-sm">{a.legenda}{a.hashtags&&'\n\n'+a.hashtags}</p>
      {a.estado==='pendente'&&<div className="flex flex-wrap gap-2">
        <Botao tamanho="pequeno" onClick={()=>void copiar([a.legenda,a.hashtags].filter(Boolean).join('\n\n'),'Legenda')}>Copiar legenda</Botao>
        <Botao tamanho="pequeno" onClick={async()=>{try{setMidias({...midias,[a.id]:await midiasDaPeca(a.id)});}catch(x){setErro(x instanceof Error?x.message:'Falha ao ler arquivo.');}}}>Abrir arquivos</Botao>
        <a className="rounded-[var(--raio-p)] border border-linha px-3 py-2 text-sm" href="https://www.instagram.com/" target="_blank" rel="noopener noreferrer">Abrir Instagram</a>
        <Botao variante="primario" disabled={ocupado!==null} onClick={()=>{if(window.confirm('Confirma que a publicação já está no ar no Instagram?'))void encerrar(a.id,true);}}>Confirmar que publiquei</Botao>
      </div>}
      {midias[a.id]?.map(m=>m.url&&<a key={m.id} href={m.url} target="_blank" rel="noopener noreferrer" className="underline text-sm">Arquivo {m.ordem+1} · abrir e salvar</a>)}
      {(a.estado==='pendente'||a.estado==='rascunho')&&<Botao variante="texto" tamanho="pequeno" disabled={ocupado!==null} onClick={()=>{if(window.confirm('Cancelar esta preparação e o lembrete?'))void encerrar(a.id,false);}}>Cancelar preparação</Botao>}
    </article>)}
    {recado&&<p role="status">{recado}</p>}{erro&&<p role="alert" className="text-sm">{erro}</p>}
  </section>;
}
