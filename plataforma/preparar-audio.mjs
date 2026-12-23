// Assets do conversor servidos no mesmo domínio, carregados apenas quando usados.
// Cloudflare Pages limita cada arquivo a 25 MiB; o WASM de 31 MiB é dividido.
import { readFileSync,writeFileSync,copyFileSync,mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const dest=fileURLToPath(new URL('./public/audio-core/',import.meta.url));
const src=fileURLToPath(new URL('./node_modules/@ffmpeg/core/dist/esm/',import.meta.url));
mkdirSync(dest,{recursive:true});
copyFileSync(join(src,'ffmpeg-core.js'),join(dest,'ffmpeg-core.js'));
const bytes=readFileSync(join(src,'ffmpeg-core.wasm'));
const n=16*1024*1024;
if(bytes.length<=n||bytes.length>2*n)throw Error('Tamanho inesperado do conversor; revise a divisão dos assets.');
writeFileSync(join(dest,'core-1.bin'),bytes.subarray(0,n));
writeFileSync(join(dest,'core-2.bin'),bytes.subarray(n));
copyFileSync(fileURLToPath(new URL('./licencas/FFMPEG-GPL-2.txt',import.meta.url)),join(dest,'GPL-2.txt'));
copyFileSync(fileURLToPath(new URL('./licencas/FFMPEG-NOTICE.txt',import.meta.url)),join(dest,'NOTICE.txt'));
