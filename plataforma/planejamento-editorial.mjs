import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { abrirNavegador } from './navegador.mjs';

const exemplo = [{ origem: 'teste-001', titulo: 'Campanha de teste', data_prevista: '2027-01-01', formato: 'Carrossel',
  etapa: 'aprovado', copy: 'Slide 1. Introdução\nSlide 2. Fechamento', legenda: 'Legenda de teste #teste', notas: 'Aguardando material.' }];
const arquivo = process.env['PROGRAMACAO_EDITORIAL'];
const lote = arquivo ? JSON.parse(await readFile(arquivo, 'utf8')) : exemplo;
const b = await abrirNavegador();
try {
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  await p.route((u) => u.origin !== 'http://localhost:4178', (r) => r.abort());
  const entrar = async (email) => {
    await p.locator('input[type="email"]').fill(email);
    await p.locator('input[type="password"]').fill('x');
    await p.locator('button[type="submit"]').click();
  };
  await p.goto('http://localhost:4178');
  await entrar('layana@astartstudio.com.br');
  await p.getByRole('link', { name: 'Clientes', exact: true }).click();
  await p.getByRole('link', { name: 'Publika.ai', exact: true }).click();
  await p.getByRole('link', { name: 'Planejamento', exact: true }).click();
  await p.getByRole('heading', { name: 'Planejamento de conteúdo' }).waitFor();
  const importar = async (n) => {
    await p.getByRole('button', { name: 'Importar programação', exact: true }).click();
    await p.locator('#editorial-arquivo').setInputFiles({ name: 'teste.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(lote)) });
    await p.getByRole('button', { name: 'Importar ' + lote.length + ' cartões', exact: true }).click();
    await p.getByRole('status').filter({ hasText: n + ' cartões novos no planejamento.' }).waitFor();
  };
  await importar(lote.length);
  await importar(0);
  const primeiro = lote[0];
  await p.getByRole('button', { name: primeiro.titulo, exact: false }).click();
  assert.equal(await p.getByLabel('Copy da arte, slides ou roteiro').inputValue(), primeiro.copy.trim());
  assert.equal(await p.getByLabel('Legenda e hashtags').inputValue(), primeiro.legenda.trim());
  await p.getByLabel('Etapa', { exact: true }).selectOption('revisao');
  await p.getByRole('button', { name: 'Salvar cartão', exact: true }).click();
  await p.getByRole('status').filter({ hasText: 'Cartão salvo.' }).waitFor();
  await p.reload();
  await p.getByRole('region', { name: 'Em revisão' }).getByRole('button', { name: primeiro.titulo, exact: false }).waitFor();
  assert.equal(await p.getByRole('button', { name: primeiro.titulo, exact: false }).count(), 1);
  await p.getByRole('link', { name: 'Calendário', exact: true }).click();
  assert.equal(await p.getByText(primeiro.titulo, { exact: true }).count(), 0, 'planejamento não alimenta a fila de publicação');
  await p.getByRole('button', { name: /sair$/i }).click();
  await entrar('bruna@mormarcas.com.br');
  await p.getByRole('link', { name: 'Feedback', exact: true }).waitFor();
  assert.equal(await p.getByRole('link', { name: 'Planejamento', exact: true }).count(), 0);
  console.log('Planejamento: importação idempotente, copy completa, mudança de etapa, persistência e isolamento do calendário.');
} finally { await b.close(); }
