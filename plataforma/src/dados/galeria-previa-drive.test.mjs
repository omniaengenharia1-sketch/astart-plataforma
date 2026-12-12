import assert from 'node:assert/strict';
import test from 'node:test';
import { previaFotoDrive } from './galeria-previa-drive.ts';

function simular(t, w, h, codifica) {
  const chamadas = [];
  let fechado = 0;
  const tela = {
    width: 0, height: 0,
    getContext: () => ({ drawImage() {}, fillRect() {} }),
    toBlob(fn, tipo, qualidade) {
      chamadas.push([this.width, this.height, tipo, qualidade]);
      fn(codifica(tipo, qualidade, this.width, this.height));
    },
  };
  const valores = {
    createImageBitmap: async (_file, options) => {
      assert.deepEqual(options, { imageOrientation: 'from-image' });
      return { width: w, height: h, close: () => { fechado++; } };
    },
    document: { createElement: () => tela },
  };
  for (const [nome, value] of Object.entries(valores)) {
    const anterior = Object.getOwnPropertyDescriptor(globalThis, nome);
    Object.defineProperty(globalThis, nome, { value, configurable: true });
    t.after(() => anterior ? Object.defineProperty(globalThis, nome, anterior) : delete globalThis[nome]);
  }
  return { chamadas, fechado: () => fechado };
}
const foto = () => new File(['original'], 'foto.jpg', { type: 'image/jpeg' });
const blob = (tipo, bytes = 80) => new Blob([new Uint8Array(bytes)], { type: tipo });

test('faz WebP maior sem recortar nem trocar os bytes do original', async t => {
  const sim = simular(t, 4000, 6000, tipo => blob(tipo));
  const arquivo = foto();
  assert.equal((await previaFotoDrive(arquivo)).type, 'image/webp');
  assert.deepEqual(sim.chamadas, [[1600, 2400, 'image/webp', 0.92]]);
  assert.equal(await arquivo.text(), 'original');
  assert.equal(sim.fechado(), 1);
});
test('não estica foto pequena e não aceita PNG disfarçado', async t => {
  const sim = simular(t, 810, 540, tipo => blob(tipo === 'image/webp' ? 'image/png' : tipo));
  assert.equal((await previaFotoDrive(foto())).type, 'image/jpeg');
  assert.deepEqual(sim.chamadas, [[810, 540, 'image/webp', 0.92], [810, 540, 'image/jpeg', 0.92]]);
});
test('diminui aos poucos se passar do limite e nunca retorna prévia pesada', async t => {
  const sim = simular(t, 6000, 4000, (tipo, _q, w) => blob(tipo, w > 2048 ? 930000 : 320000));
  assert.equal((await previaFotoDrive(foto())).size, 320000);
  assert.deepEqual(sim.chamadas.map(c => c[0]), [2400, 2400, 2400, 2048]);
});
test('falha de codificação, vídeo e tamanho excessivo não viram sucesso', async t => {
  const sim = simular(t, 6000, 4000, tipo => blob(tipo, 930000));
  await assert.rejects(previaFotoDrive(new File(['video'], 'filme.mp4', {type:'video/mp4'})), /só para fotos/);
  assert.equal(sim.chamadas.length, 0);
  await assert.rejects(previaFotoDrive(foto()), /limite/);
  assert.equal(sim.fechado(), 1);
});
