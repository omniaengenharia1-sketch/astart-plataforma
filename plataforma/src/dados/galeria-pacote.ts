import { Zip, ZipPassThrough } from 'fflate';

type Arquivo = { id: string; nome: string; bytes: number | null; url: string | null };
export type OriginalDisponivel = Omit<Arquivo, 'url'> & { url: string };

/** Confere a entrega inteira antes de abrir o gravador ou iniciar downloads. */
export function validarPacote(arquivos: Arquivo[], esperados: readonly string[]): OriginalDisponivel[] {
  const encontrados = new Map(arquivos.map((a) => [a.id, a]));
  const ids = new Set(esperados);
  if (!ids.size) throw new Error('Não há nada para baixar.');
  if (ids.size !== esperados.length || encontrados.size !== arquivos.length ||
      encontrados.size !== ids.size) {
    throw new Error('A lista de fotos e vídeos mudou. Atualize a galeria antes de baixar tudo.');
  }
  const prontos: OriginalDisponivel[] = [];
  for (const id of esperados) {
    const a = encontrados.get(id);
    if (!a) throw new Error('A lista de fotos e vídeos mudou. Atualize a galeria antes de baixar tudo.');
    if (!a.url) throw new Error('Não consegui preparar ' + a.nome + '. Nenhum download foi iniciado.');
    prontos.push({ ...a, url: a.url });
  }
  return prontos;
}

type Saida = Pick<FileSystemWritableFileStream, 'write' | 'close' | 'abort'>;
const LIMITE_ZIP = 0xffffffff;

/** ZIP32 sem compressão. Lotes muito grandes mantêm o caminho um a um. */
export function excedeZip(arquivos: OriginalDisponivel[]) {
  return arquivos.length >= 65535 ||
    arquivos.reduce((n, a) => n + (a.bytes ?? 0) + 2048, 0) >= LIMITE_ZIP;
}

export async function gravarPacote(
  arquivos: OriginalDisponivel[],
  saida: Saida,
  aoProgredir: (feitos: number, total: number) => void,
  buscar: typeof fetch = fetch,
) {
  try {
    const zip = new Zip();
    const fila: Uint8Array[] = [];
    let erroZip: Error | null = null;
    let escrito = 0;
    const nomes = new Set<string>();
    zip.ondata = (err, dados) => {
      if (err) erroZip = err;
      else if (dados.length) fila.push(dados);
    };
    const drenar = async () => {
      while (fila.length) {
        const bloco = fila.shift()!;
        escrito += bloco.length;
        if (escrito >= LIMITE_ZIP) throw new Error('A entrega é grande demais para um único ZIP.');
        await saida.write(bloco as unknown as BufferSource);
      }
      if (erroZip) throw erroZip;
    };
    for (const [i, a] of arquivos.entries()) {
      const resposta = await buscar(a.url);
      if (!resposta.ok || !resposta.body) throw new Error('Falhou ao baixar ' + a.nome + '.');
      // ZIP plano: preserva nomes normais, sem caminhos nem colisões na extração.
      const base = a.nome.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '_').trim().replace(/[. ]+$/, '') || 'arquivo';
      const p = base.lastIndexOf('.');
      let nome = base;
      for (let repeticao = 2; nomes.has(nome.normalize().toLowerCase()); repeticao++) {
        nome = p > 0 ? base.slice(0, p) + ' (' + repeticao + ')' + base.slice(p) : base + ' (' + repeticao + ')';
      }
      nomes.add(nome.normalize().toLowerCase());
      const entrada = new ZipPassThrough(nome);
      zip.add(entrada);
      const leitor = resposta.body.getReader();
      let bytes = 0;
      try {
        for (;;) {
          const { done, value } = await leitor.read();
          if (done) break;
          bytes += value.byteLength;
          entrada.push(value, false);
          await drenar();
        }
      } catch (err) {
        await leitor.cancel().catch(() => {});
        throw err;
      } finally {
        leitor.releaseLock();
      }
      if (a.bytes && bytes !== a.bytes) throw new Error('O arquivo ' + a.nome + ' chegou incompleto.');
      entrada.push(new Uint8Array(0), true);
      await drenar();
      if (i + 1 < arquivos.length) aoProgredir(i + 1, arquivos.length);
    }
    zip.end();
    await drenar();
    await saida.close(); // somente a entrega completa substitui o ZIP no disco
  } catch (err) {
    await saida.abort().catch(() => {});
    throw err;
  }
  aoProgredir(arquivos.length, arquivos.length);
}

/** Fallback para Safari, mobile e Chrome quando o seletor de arquivos é bloqueado. */
export const LIMITE_ZIP_MEMORIA = 64 * 1024 * 1024;

export function cabeZipEmMemoria(arquivos: OriginalDisponivel[]) {
  return arquivos.length < 65535 && arquivos.every(a => a.bytes !== null && Number.isSafeInteger(a.bytes) && a.bytes >= 0)
    && arquivos.reduce((n, a) => n + (a.bytes ?? 0) + 2048, 0) <= LIMITE_ZIP_MEMORIA;
}

export async function pacoteEmMemoria(
  arquivos: OriginalDisponivel[],
  progresso: (feitos: number, total: number) => void,
  buscar: typeof fetch = fetch,
): Promise<Blob> {
  if (!cabeZipEmMemoria(arquivos)) throw new Error('Este lote é grande demais para baixar num ZIP neste navegador.');
  const partes: Uint8Array<ArrayBuffer>[] = [];
  let total = 0;
  await gravarPacote(arquivos, {
    async write(chunk) {
      if (!(chunk instanceof Uint8Array)) throw new Error('Parte do ZIP inválida.');
      total += chunk.byteLength;
      if (total > LIMITE_ZIP_MEMORIA) throw new Error('O ZIP ultrapassou o limite deste navegador.');
      partes.push(new Uint8Array(chunk));
    },
    async close() { /* Blob só é criado quando a validação termina. */ },
    async abort() { partes.length = 0; },
  }, progresso, buscar);
  return new Blob(partes, { type: 'application/zip' });
}
