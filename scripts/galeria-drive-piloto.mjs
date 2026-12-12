import { createHash, randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const BASE = 'https://www.googleapis.com';
const FOLDER = 'application/vnd.google-apps.folder';
const ROOT = '1F2M5K5hT1na6b5wEITheF1r17tdglOuh';
const FOTO = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/n8sAAAAASUVORK5CYII=', 'base64');
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

function id(value) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{8,128}$/.test(value)) throw new Error('ID de Drive inválido.');
  return value;
}

/** Piloto explícito. Não é chamado pela aplicação nem lê fotos da agência. */
export async function testarDrive({ token, root = ROOT, fetcher = globalThis.fetch }) {
  if (typeof token !== 'string' || !token.trim()) throw new Error('Falta a autorização da API Google Drive.');
  const rootId = id(root);
  const request = async (path, options = {}) => {
    const url = new URL(path, BASE);
    if (url.origin !== BASE) throw new Error('Endereço do Drive inválido.');
    const response = await fetcher(url, {
      ...options,
      redirect: 'error',
      headers: { ...options.headers, Authorization: 'Bearer ' + token },
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`Drive recusou a etapa (${response.status}).`);
    return response;
  };
  const json = async (path, options) => (await request(path, options)).json();
  const verifyFolder = async (folderId, expectedParent) => {
    const path = '/drive/v3/files/' + id(folderId);
    const f = await json(path + '?fields=id,mimeType,trashed,parents,inheritedPermissionsDisabled,capabilities(canAddChildren)');
    if (f.id !== folderId || f.mimeType !== FOLDER || f.trashed !== false ||
        f.capabilities?.canAddChildren !== true) {
      throw new Error('A credencial não tem acesso de gravação à pasta correta.');
    }
    if (expectedParent && !f.parents?.includes(expectedParent)) {
      throw new Error('Subpasta fora do destino autorizado.');
    }
    if (!expectedParent && f.inheritedPermissionsDisabled !== true) {
      throw new Error('A pasta principal precisa continuar com acesso limitado.');
    }
    let pageToken;
    do {
      const query = new URLSearchParams({ fields: 'nextPageToken,permissions(type,view,deleted)', pageSize: '100' });
      if (pageToken) query.set('pageToken', pageToken);
      const p = await json(path + '/permissions?' + query);
      if (!Array.isArray(p.permissions)) throw new Error('Não foi possível verificar o compartilhamento.');
      if (p.permissions.some((entry) => !entry.deleted && ['anyone','domain'].includes(entry.type) && entry.view !== 'metadata')) {
        throw new Error('A pasta dá acesso por link público ou à organização inteira.');
      }
      pageToken = p.nextPageToken;
    } while (pageToken);
  };

  await verifyFolder(rootId);
  const nome = 'Teste Astart (sem fotos de clientes) ' + randomUUID().slice(0, 8);
  const folder = await json('/drive/v3/files?fields=id', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: nome, mimeType: FOLDER, parents: [rootId] }),
  });
  const folderId = id(folder.id);
  await verifyFolder(folderId, rootId);

  const boundary = 'astart_' + randomUUID().replaceAll('-', '');
  const fileName = 'teste-sem-fotos-de-clientes.png';
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name: fileName, mimeType: 'image/png', parents: [folderId] })}\r\n--${boundary}\r\nContent-Type: image/png\r\n\r\n`),
    FOTO,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const file = await json('/upload/drive/v3/files?uploadType=multipart&fields=id,parents,size', {
    method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body,
  });
  const fileId = id(file.id);
  if (!file.parents?.includes(folderId) || Number(file.size) !== FOTO.length) {
    throw new Error('O arquivo não retornou no destino ou no tamanho esperado.');
  }
  const original = await request('/drive/v3/files/' + fileId + '?alt=media');
  const digest = sha256(Buffer.from(await original.arrayBuffer()));
  if (digest !== sha256(FOTO)) throw new Error('O arquivo recebido não é idêntico ao enviado.');
  return { folderId, fileId, nome, bytes: FOTO.length, sha256: digest };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  testarDrive({token: process.env.ASTART_DRIVE_PILOT_TOKEN}).then(
    (resultado) => console.log(JSON.stringify(resultado, null, 2)),
    (e) => { console.error(e.message); process.exitCode = 1; },
  );
}
