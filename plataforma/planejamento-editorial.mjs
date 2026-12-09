import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { abrirNavegador } from './navegador.mjs';

const exemplo = [{ origem: 'teste-001', titulo: 'Campanha de teste', data_prevista: '2027-01-01', formato: 'Carrossel',
  etapa: 'aprovado', copy: 'Slide 1. Introdução\nSlide 2. Fechamento', legenda: 'Legenda de teste #teste', notas: 'Aguardando material.' },
  { origem: 'teste-dia-10', titulo: 'Pauta do dia 10', data_prevista: '2026-12-10', formato: 'Estático',
    etapa: 'rascunho', copy: '', legenda: '', notas: '' },
  { origem: 'teste-dia-25', titulo: 'Pauta de Natal', data_prevista: '2026-12-25', formato: 'Estático',
    etapa: 'aprovado', copy: '', legenda: '', notas: '' },
  { origem: 'teste-arquivo', titulo: 'Especial com data passada', data_prevista: null, formato: 'Estático',
    etapa: 'pausado', copy: '', legenda: '', notas: 'Histórico' }];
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
  if (process.env.EDITORIAL_IMAGEM) {
    await p.setViewportSize({ width: 1440, height: 1000 });
    await p.getByLabel('Filtrar por mês').selectOption('2026-12');
    await p.getByRole('region', { name: '10/12, quinta-feira', exact: true }).waitFor();
    await p.getByRole('region', { name: '25/12, sexta-feira', exact: true }).waitFor();
    await p.screenshot({ path: process.env.EDITORIAL_IMAGEM, fullPage: true, animations: 'disabled' });
    await p.getByLabel('Filtrar por mês').selectOption('');
  }
  if (!arquivo) {
    assert.equal(await p.getByRole('heading', { name: '10/12, quinta-feira', exact: true }).count(), 1);
    assert.equal(await p.getByRole('heading', { name: '25/12, sexta-feira', exact: true }).count(), 1);
    assert.equal(await p.getByRole('heading', { name: 'Rascunho', exact: true }).count(), 0);
    assert.deepEqual(await p.locator('time[datetime]').evaluateAll((ts) => ts.map((t) => t.dateTime)),
      ['2026-12-10', '2026-12-25', '2027-01-01']);
    assert.equal(await p.getByText('Especial com data passada').isVisible(), false);
    await p.getByText('Fora da programação (1)').click();
    assert.equal(await p.getByText('Especial com data passada').isVisible(), true);
    await p.getByLabel('Filtrar por mês').selectOption('2026-12');
    assert.equal(await p.locator('time[datetime]').count(), 2);
    await p.getByLabel('Filtrar por mês').selectOption('');
  }
  const primeiro = lote.find((c) => c.data_prevista && c.etapa !== 'pausado');
  assert.ok(primeiro);

  await p.getByRole('button', { name: primeiro.titulo, exact: false }).click();
  assert.equal(await p.getByLabel('Copy da arte, slides ou roteiro').inputValue(), primeiro.copy.trim());
  assert.equal(await p.getByLabel('Legenda e hashtags').inputValue(), primeiro.legenda.trim());
  await p.getByLabel('Etapa', { exact: true }).selectOption('revisao');
  await p.getByLabel('Data prevista', { exact: true }).fill('2026-12-10');
  await p.getByRole('button', { name: 'Salvar cartão', exact: true }).click();
  await p.getByRole('status').filter({ hasText: 'Cartão salvo.' }).waitFor();
  await p.reload();
  const alterado = p.getByRole('region', { name: '10/12, quinta-feira', exact: true }).getByRole('button', { name: primeiro.titulo, exact: false });
  await alterado.waitFor();
  assert.match(await alterado.textContent(), /Em revisão/);
  assert.equal(await p.getByRole('button', { name: primeiro.titulo, exact: false }).count(), 1);
  await p.getByRole('link', { name: 'Calendário', exact: true }).click();
  assert.equal(await p.getByText(primeiro.titulo, { exact: true }).count(), 0, 'planejamento não alimenta a fila de publicação');
  await p.getByRole('button', { name: /sair$/i }).click();
  await entrar('bruna@mormarcas.com.br');
  await p.getByRole('link', { name: 'Feedback', exact: true }).waitFor();
  assert.equal(await p.getByRole('link', { name: 'Planejamento', exact: true }).count(), 0);
  console.log('Planejamento: importação idempotente, copy completa, mudança de etapa, persistência e isolamento do calendário.');
} finally { await b.close(); }
