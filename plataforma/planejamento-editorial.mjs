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
  if (!arquivo || process.env.EDITORIAL_IMAGEM_REFERENCIA) {
    const imagem = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJ0sAAAAASUVORK5CYII=', 'base64');
    await alterado.click();
    const anexos = p.getByRole('region', { name: 'Anexos de referência' });
    const escolher = anexos.getByLabel('Escolher arquivo de referência');
    const anexar = anexos.getByRole('button', { name: 'Anexar arquivo' });
    const arquivoExemplo = 'referencia-de-arte.png';
    await escolher.setInputFiles({ name: 'invalido.html', mimeType: 'text/html', buffer: Buffer.from('<p>teste</p>') });
    await anexar.click();
    await anexos.getByRole('alert').getByText(/Escolha uma imagem/).waitFor();
    await escolher.setInputFiles({ name: arquivoExemplo, mimeType: 'image/png', buffer: imagem });
    await anexar.click();
    await anexos.getByRole('button', { name: 'Baixar ' + arquivoExemplo }).waitFor();
    await p.reload();
    await alterado.click();
    const baixar = anexos.getByRole('button', { name: 'Baixar ' + arquivoExemplo });
    await baixar.waitFor();
    const baixado = p.waitForEvent('download');
    await baixar.click();
    const download = await baixado;
    assert.equal(download.suggestedFilename(), arquivoExemplo);
    assert.deepEqual(await readFile(await download.path()), imagem);
    if (process.env.EDITORIAL_IMAGEM_REFERENCIA) {
      await p.setViewportSize({ width: 1360, height: 1000 });
      await anexos.screenshot({ path: process.env.EDITORIAL_IMAGEM_REFERENCIA, animations: 'disabled' });
    }
    await anexos.getByRole('button', { name: 'Remover ' + arquivoExemplo }).click();
    await anexos.getByRole('button', { name: 'Cancelar' }).click();
    assert.equal(await baixar.count(), 1);
    await anexos.getByRole('button', { name: 'Remover ' + arquivoExemplo }).click();
    await anexos.getByRole('button', { name: 'Confirmar remoção' }).click();
    await anexos.getByText('Nenhum arquivo anexado.').waitFor();
    await p.getByRole('button', { name: 'Novo cartão' }).click();
    await anexos.getByText(/Salve o cartão/).waitFor();
    await p.getByLabel('Título', { exact: true }).fill('Cartão criado no teste');
    await p.getByRole('button', { name: 'Salvar cartão' }).click();
    await escolher.waitFor({ state: 'attached' });
    await anexos.getByText('Nenhum arquivo anexado.').waitFor();
    await p.getByRole('button', { name: 'Fechar cartão' }).click();
  }
  await p.getByRole('link', { name: 'Calendário', exact: true }).click();
  assert.equal(await p.getByText(primeiro.titulo, { exact: true }).count(), 0, 'planejamento não alimenta a fila de publicação');
  await p.getByRole('button', { name: /sair$/i }).click();
  await entrar('bruna@mormarcas.com.br');
  await p.getByRole('link', { name: 'Feedback', exact: true }).waitFor();
  assert.equal(await p.getByRole('link', { name: 'Planejamento', exact: true }).count(), 0);
  console.log('Planejamento: importação idempotente, copy completa, mudança de etapa, persistência e isolamento do calendário.');
} finally { await b.close(); }
