import { chromium } from 'playwright-core';
import { execFileSync, spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const root=mkdtempSync(join(tmpdir(),'astart-mix-'));
const video=join(root,'video.mp4'),music=join(root,'audio.mp3'),out=join(root,'out.mp4');
execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=size=360x640:rate=24','-f','lavfi','-i','sine=frequency=440:sample_rate=48000','-t','2','-c:v','libx264','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart',video]);
execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','sine=frequency=880:sample_rate=48000','-t','4','-c:a','libmp3lame',music]);
const port=4189; const serve=spawn('npm',['run','dev','--','--host','127.0.0.1','--port',String(port)],{stdio:'ignore',detached:true});
let browser;
try{
 for(let i=0;i<30;i++){ try{if((await fetch('http://127.0.0.1:'+port)).ok)break;}catch{}await new Promise(r=>setTimeout(r,500));}
 browser=await chromium.launch({executablePath:process.env.CHROME||undefined,args:['--no-sandbox']});
 const page=await browser.newPage(); await page.goto('http://127.0.0.1:'+port);
 const mix=await page.evaluate(async({video,audio})=>{
  const {misturarAudio}=await import('/src/dados/misturarAudio.ts');
  const file=(base64,name,type)=>new File([Uint8Array.from(atob(base64),x=>x.charCodeAt(0))],name,{type});
  const result=await misturarAudio(file(video,'teste.mp4','video/mp4'),file(audio,'teste.mp3','audio/mpeg'),{volumeVideo:75,volumeMusica:35,inicioMusica:0},()=>{},new AbortController().signal);
  return [...new Uint8Array(await result.arrayBuffer())];
 },{video:readFileSync(video).toString('base64'),audio:readFileSync(music).toString('base64')});
 writeFileSync(out,Buffer.from(mix));
 const meta=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',out],{encoding:'utf8'}));
 assert(meta.streams.some(s=>s.codec_type==='video'&&s.codec_name==='h264'&&s.width===360&&s.height===640));
 assert(meta.streams.some(s=>s.codec_type==='audio'&&s.codec_name==='aac'));
 assert(Math.abs(Number(meta.format.duration)-2)<0.2);
 // The audio must actually contain BOTH tones. Checking only the AAC track is insufficient.
 const pcm=execFileSync('ffmpeg',['-v','error','-i',out,'-vn','-ac','1','-ar','8000','-f','f32le','-']);
 const samples=new Float32Array(pcm.buffer,pcm.byteOffset,Math.floor(pcm.byteLength/4));const power=(hz)=>{let x=0,y=0;for(let i=1000;i<Math.min(samples.length,12000);i++){const radians=2*Math.PI*hz*i/8000;x+=samples[i]*Math.cos(radians);y+=samples[i]*Math.sin(radians);}return Math.hypot(x,y);};
 assert(power(440)>100&&power(880)>50,'música e som original precisam estar presentes');
 console.log('OK MP4 H.264/AAC, duração correta, os dois sinais de áudio presentes');
}finally{await browser?.close();try{process.kill(-serve.pid,'SIGTERM')}catch{}rmSync(root,{recursive:true,force:true});}
