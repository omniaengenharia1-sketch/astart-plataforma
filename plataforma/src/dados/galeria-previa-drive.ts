// Fotos do Drive têm uma prévia maior independente da miniatura da grade.
// O original não passa pelo canvas: só esta derivada será recodificada.
const LIMITE_LADO = 2400;
const LIMITE_BYTES = 900 * 1024;

export async function previaFotoDrive(arquivo: File): Promise<Blob> {
  if (!arquivo.type.startsWith('image/')) {
    throw new Error('A prévia ampliada é só para fotos.');
  }
  const bitmap = await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
  try {
    const tela = document.createElement('canvas');
    const ctx = tela.getContext('2d');
    if (!ctx) throw new Error('O navegador não conseguiu preparar a prévia ampliada.');

    const lado = Math.max(bitmap.width, bitmap.height);
    if (!Number.isFinite(lado) || lado <= 0) throw new Error('Dimensões de foto inválidas.');
    const limites = new Set([LIMITE_LADO, 2048, 1792, 1536].map((n) => Math.min(n, lado)));
    let webpSuportado = true;
    for (const limite of limites) {
      const escala = limite / lado;
      tela.width = Math.max(1, Math.round(bitmap.width * escala));
      tela.height = Math.max(1, Math.round(bitmap.height * escala));
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, tela.width, tela.height);
      ctx.drawImage(bitmap, 0, 0, tela.width, tela.height);

      for (const qualidade of [0.92, 0.87, 0.82]) {
        let tipo = webpSuportado ? 'image/webp' : 'image/jpeg';
        const codificar = (formato: string) =>
          new Promise<Blob | null>((resolve) => tela.toBlob(resolve, formato, qualidade));
        let blob = await codificar(tipo);
        if (tipo === 'image/webp' && blob?.type !== tipo) {
          // Alguns navegadores ignoram o formato solicitado e retornam PNG.
          webpSuportado = false;
          tipo = 'image/jpeg';
          blob = await codificar(tipo);
        }
        if (blob?.type === tipo && blob.size > 0 && blob.size <= LIMITE_BYTES) return blob;
      }
    }
    throw new Error('A prévia ampliada ficou acima do limite ou não pôde ser codificada.');
  } finally {
    bitmap.close();
  }
}
