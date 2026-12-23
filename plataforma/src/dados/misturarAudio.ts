import { LIMITE_VIDEO_BYTES } from './formatos';
export type OpcoesMix = { volumeVideo:number; volumeMusica:number; inicioMusica:number };
export function tipoMp4Disponivel():string|null {
  return typeof WebAssembly==='object'&&typeof Worker!=='undefined'?'video/mp4':null;
}
type Info = {streams?:{codec_type:string;codec_name:string;width?:number;height?:number;pix_fmt?:string;duration?:string}[];format?:{duration?:string}};
const maxEntrada=150*1024*1024;
function volume(n:number){if(!Number.isFinite(n))throw Error('Volume inválido.');return Math.max(0,Math.min(1,n/100));}
async function parte(url:string,esperados:number|undefined,signal:AbortSignal){
  const res=await fetch(url,{signal});
  if(!res.ok)throw Error('Não consegui carregar o conversor de áudio.');
  const b=await res.arrayBuffer();
  if((esperados!==undefined&&b.byteLength!==esperados)||b.byteLength===0||b.byteLength>16*1024*1024)throw Error('Conversor incompleto, tente novamente.');
  return b;
}
/** Processa localmente, sem enviar os arquivos a serviço externo. Só o MP4 final aprovado vai ao Storage. */
export async function misturarAudio(video:File,musica:File,o:OpcoesMix,progresso:(p:number)=>void,signal:AbortSignal):Promise<File>{
  if(!tipoMp4Disponivel())throw Error('O navegador não suporta a edição local de áudio.');
  if(!video.type.startsWith('video/')||!musica.type.startsWith('audio/')||video.size>maxEntrada||musica.size>30*1024*1024)throw Error('Escolha um vídeo de até 150 MB e um áudio de até 30 MB.');
  const {FFmpeg}=await import('@ffmpeg/ffmpeg');
  const ff=new FFmpeg();
  let wasmUrl:string|undefined;
  const abortar=()=>ff.terminate();signal.addEventListener('abort',abortar,{once:true});
  const timeout=window.setTimeout(abortar,180_000);
  try{
    if(signal.aborted)throw Error('Renderização cancelada.');
    const [a,b]=await Promise.all([parte('/audio-core/core-1.bin',16*1024*1024,signal),parte('/audio-core/core-2.bin',undefined,signal)]);
    const h=new Uint8Array(a.slice(0,4));if(h[0]!==0||h[1]!==97||h[2]!==115||h[3]!==109)throw Error('Conversor inválido.');
    wasmUrl=URL.createObjectURL(new Blob([a,b],{type:'application/wasm'}));
    progresso(0.08);
    await ff.load({coreURL:new URL('/audio-core/ffmpeg-core.js',location.origin).href,wasmURL:wasmUrl}, {signal});
    await ff.writeFile('video.in',new Uint8Array(await video.arrayBuffer()),{signal});
    await ff.writeFile('audio.in',new Uint8Array(await musica.arrayBuffer()),{signal});
    const probe=async(path:string):Promise<Info>=>{
      const ret=await ff.ffprobe(['-v','error','-show_streams','-show_format','-of','json',path,'-o',path+'.json'],15000,{signal});
      if(ret>0)throw Error('Arquivo não reconhecido pelo conversor.');
      const json=await ff.readFile(path+'.json','utf8',{signal});if(typeof json!=='string')throw Error('Arquivo inválido.');return JSON.parse(json) as Info;
    };
    const info=await probe('video.in'), musicaInfo=await probe('audio.in');
    const dur=Number(info.format?.duration), durMusica=Number(musicaInfo.format?.duration);
    const imagem=info.streams?.find(x=>x.codec_type==='video');
    const temAudio=info.streams?.some(x=>x.codec_type==='audio')===true;
    if(!imagem||!Number.isFinite(dur)||dur<=0||dur>180)throw Error('O vídeo precisa ter até 3 minutos.');
    if(!musicaInfo.streams?.some(x=>x.codec_type==='audio')||!Number.isFinite(durMusica)||!Number.isFinite(o.inicioMusica)||o.inicioMusica<0||o.inicioMusica>=durMusica)throw Error('Trecho da música inválido.');
    const volV=volume(o.volumeVideo),volM=volume(o.volumeMusica);
    const baseMusica='[1:a]volume='+volM+',apad,atrim=duration='+dur+'[mus]';
    const filtros=temAudio?baseMusica+';[0:a]volume='+volV+',apad,atrim=duration='+dur+'[orig];[orig][mus]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[aout]':baseMusica;
    const copiar=imagem.codec_name==='h264'&&imagem.pix_fmt==='yuv420p'&&Math.max(imagem.width??0,imagem.height??0)<=1920;
    const codificar=copiar?['-c:v','copy']:['-vf',"scale=w='min(iw,1920)':h='min(ih,1920)':force_original_aspect_ratio=decrease:force_divisible_by=2",'-c:v','libx264','-preset','veryfast','-crf','22','-pix_fmt','yuv420p'];
    ff.on('progress',({progress})=>progresso(0.15+0.8*Math.max(0,Math.min(1,progress))));
    const args=['-i','video.in','-ss',String(o.inicioMusica),'-i','audio.in','-filter_complex',filtros,'-map','0:v:0','-map',temAudio?'[aout]':'[mus]',...codificar,'-c:a','aac','-b:a','160k','-ar','48000','-t',String(dur),'-movflags','+faststart','-y','resultado.mp4'];
    if(await ff.exec(args,150000,{signal})!==0)throw Error('Não consegui combinar o vídeo e a música. Tente um clipe menor ou envie um MP4 já editado.');
    const out=await ff.readFile('resultado.mp4','binary',{signal});
    if(!(out instanceof Uint8Array)||out.byteLength<16||out.byteLength>LIMITE_VIDEO_BYTES)throw Error('Resultado fora do limite de tamanho.');
    const resultado=await probe('resultado.mp4');
    if(!resultado.streams?.some(x=>x.codec_type==='video'&&x.codec_name==='h264')||!resultado.streams.some(x=>x.codec_type==='audio'&&x.codec_name==='aac')||Math.abs(Number(resultado.format?.duration)-dur)>0.5)throw Error('Resultado incompleto ou codec incompatível.');
    if(String.fromCharCode(...out.slice(4,8))!=='ftyp')throw Error('O resultado não é MP4.');
    progresso(1);return new File([new Uint8Array(out)],video.name.replace(/\.[^.]+$/,'')+'-com-trilha.mp4',{type:'video/mp4'});
  }catch(x){if(signal.aborted)throw Error('Renderização cancelada.');throw x instanceof Error?x:Error('Renderização interrompida; tente um clipe menor.');}
  finally{clearTimeout(timeout);signal.removeEventListener('abort',abortar);ff.terminate();if(wasmUrl)URL.revokeObjectURL(wasmUrl);}
}
