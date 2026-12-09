import { sb } from './supabase';

export const LIMITE_REFERENCIA = 25 * 1024 * 1024;
const formatos: Readonly<Record<string, string>> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  gif: 'image/gif', pdf: 'application/pdf', mp4: 'video/mp4', mov: 'video/quicktime',
};
export const ACEITA_REFERENCIA = Object.keys(formatos).map((ext) => '.' + ext).join(',');
const BUCKET = 'referencias-editoriais';
const prefixo = (cliente: string, cartao: string) => cliente + '/' + cartao;
const nomeVisivel = (chave: string) => chave.slice(37);
export type ReferenciaEditorial = { chave: string; nome: string; tamanho: number | null };
type Local = { caminho: string; arquivo: Blob };

async function bancoExemplo(): Promise<IDBDatabase> {
  return new Promise((ok, falha) => {
    const req = indexedDB.open('astart-exemplo-referencias', 1);
    req.onupgradeneeded = () => { req.result.createObjectStore('arquivos', { keyPath: 'caminho' }); };
    req.onerror = () => falha(req.error);
    req.onsuccess = () => ok(req.result);
  });
}
async function operacaoLocal<T>(modo: IDBTransactionMode, fn: (loja: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await bancoExemplo();
  try {
    return await new Promise((ok, falha) => {
      const tx = db.transaction('arquivos', modo);
      const req = fn(tx.objectStore('arquivos'));
      tx.oncomplete = () => ok(req.result);
      tx.onabort = () => falha(tx.error ?? new Error('Não consegui acessar o arquivo de exemplo.'));
    });
  } finally { db.close(); }
}

export async function listarReferencias(cliente: string, cartao: string): Promise<ReferenciaEditorial[]> {
  const pasta = prefixo(cliente, cartao);
  if (!sb) {
    const dados = await operacaoLocal<Local[]>('readonly', (loja) => loja.getAll(IDBKeyRange.bound(pasta + '/', pasta + '/\uffff')));
    return dados.map(({ caminho, arquivo }) => {
      const chave = caminho.slice(pasta.length + 1);
      return { chave, nome: nomeVisivel(chave), tamanho: arquivo.size };
    });
  }
  const bucket = sb.storage.from(BUCKET);
  const lista: ReferenciaEditorial[] = [];
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await bucket.list(pasta, { limit: 100, offset, sortBy: { column: 'name', order: 'asc' } });
    if (error || !data) throw new Error('Não consegui carregar as referências.');
    for (const item of data) {
      if (!item.id) continue; // não é um arquivo
      const tamanho: unknown = item.metadata?.size;
      lista.push({ chave: item.name, nome: nomeVisivel(item.name), tamanho: typeof tamanho === 'number' ? tamanho : null });
    }
    if (data.length < 100) return lista;
  }
}

export async function anexarReferencia(cliente: string, cartao: string, arquivo: File) {
  const ext = arquivo.name.split('.').pop()?.toLowerCase() ?? '';
  const tipo = Object.hasOwn(formatos, ext) ? formatos[ext] : undefined;
  if (!tipo || !arquivo.name.includes('.') || (arquivo.type && arquivo.type !== 'application/octet-stream' && arquivo.type !== tipo)) {
    throw new Error('Escolha uma imagem, um PDF ou um vídeo MP4/MOV.');
  }
  if (arquivo.size === 0 || arquivo.size > LIMITE_REFERENCIA) throw new Error('O arquivo precisa ter conteúdo e até 25 MB.');
  const base = arquivo.name.slice(0, -(ext.length + 1)).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._() -]/g, '_').trim().slice(0, 100) || 'referencia';
  const caminho = prefixo(cliente, cartao) + '/' + crypto.randomUUID() + '_' + base + '.' + ext;
  if (!sb) {
    await operacaoLocal<IDBValidKey>('readwrite', (loja) => loja.add({ caminho, arquivo }));
    return;
  }
  const { error } = await sb.storage.from(BUCKET).upload(caminho, arquivo, { contentType: tipo, upsert: false });
  if (error) throw new Error('Não consegui anexar o arquivo. Confira o acesso ou tente novamente.');
}

export async function baixarReferencia(cliente: string, cartao: string, ref: ReferenciaEditorial) {
  const caminho = prefixo(cliente, cartao) + '/' + ref.chave;
  let arquivo: Blob;
  if (!sb) {
    const dado = await operacaoLocal<Local | undefined>('readonly', (loja) => loja.get(caminho));
    if (!dado) throw new Error('Não encontrei o arquivo.');
    arquivo = dado.arquivo;
  } else {
    const { data, error } = await sb.storage.from(BUCKET).download(caminho);
    if (error || !data) throw new Error('Não consegui baixar a referência.');
    arquivo = data;
  }
  const url = URL.createObjectURL(arquivo);
  const a = document.createElement('a');
  a.href = url;
  a.download = ref.nome;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export async function removerReferencia(cliente: string, cartao: string, ref: ReferenciaEditorial) {
  const caminho = prefixo(cliente, cartao) + '/' + ref.chave;
  if (!sb) {
    await operacaoLocal<undefined>('readwrite', (loja) => loja.delete(caminho));
    return;
  }
  const { error } = await sb.storage.from(BUCKET).remove([caminho]);
  if (error) throw new Error('Não consegui remover o anexo.');
}
