import assert from 'node:assert/strict';
import { abrirNavegador } from './navegador.mjs';

const navegador = await abrirNavegador();
try {
  const p = await navegador.newPage({ viewport: { width: 390, height: 844 } });
  const fora = [];
  p.on('request', (r) => { if (!r.url().startsWith('http://localhost:4178/')) fora.push(r.url()); });
  await p.route((u) => u.origin !== 'http://localhost:4178', (r) => r.abort());
  p.setDefaultTimeout(7000);
  const entrar = async (email) => {
    await p.locator('input[type="email"]').fill(email);
    await p.locator('input[type="password"]').fill('x');
    await p.locator('button[type="submit"]').click();
  };
  const feedbacks = () => p.getByRole('link', { name: 'Feedbacks', exact: true }).click();
  const nova = () => p.getByRole('button', { name: 'Nova pesquisa' }).click();
  const abrir = () => p.getByRole('button', { name: 'Abrir no portal' }).click();
  const mor = () => p.getByLabel('Cliente', { exact: true }).selectOption('exemplo-mor');

  await p.goto('http://localhost:4178/');
  await entrar('layana@astartstudio.com.br');
  // Reproduz o caso real: e-mail de cobrança salvo, mas sem usuário do portal.
  await p.getByRole('link', { name: 'Clientes', exact: true }).click();
  await p.getByRole('button', { name: 'Novo cliente' }).click();
  await p.locator('#nome').fill('Agência de teste NPS');
  await p.getByRole('button', { name: /escolher serviço/i }).click();
  await p.getByRole('button', { name: 'Gestão Digital por mês' }).click();
  await p.locator('#srv-gestao_digital-valor').pressSequentially('100000');
  await p.locator('#email-cobranca').fill('financeiro@agencia.example');
  await p.getByRole('button', { name: 'Cadastrar cliente' }).click();
  await p.waitForURL(/\/clientes\/[^/]+$/);
  const ficha = new URL(p.url()).pathname;

  await feedbacks();
  await nova();
  await p.getByLabel('Cliente', { exact: true }).selectOption({ label: 'Agência de teste NPS' });
  await p.getByText('Salvar um e-mail na ficha não libera o portal.', { exact: false }).waitFor();
  assert.equal(await p.getByRole('button', { name: 'Abrir no portal' }).isDisabled(), true);
  assert.equal(await p.getByRole('link', { name: 'Abrir ficha do cliente' }).getAttribute('href'), ficha);
  await p.getByRole('button', { name: 'Cancelar', exact: true }).click();

  const pendenciasAntes = await p.getByRole('complementary', { name: 'Pesquisas sem resposta' }).innerText();
  await p.getByRole('button', { name: 'Testar pesquisa', exact: true }).click();
  await p.getByRole('button', { name: '10', exact: true }).click();
  await p.getByLabel('Quer escrever algo?').fill('Nota só de teste não deve aparecer');
  await p.getByRole('button', { name: 'Simular envio da nota' }).click();
  await p.getByRole('status').filter({ hasText: 'Teste concluído. Nenhuma resposta foi registrada.' }).waitFor();
  await p.getByRole('button', { name: 'Fechar teste' }).click();
  assert.equal(await p.getByText('Nota só de teste não deve aparecer', { exact: false }).count(), 0);
  assert.equal(await p.getByRole('complementary', { name: 'Pesquisas sem resposta' }).innerText(), pendenciasAntes);

  await nova();
  await mor();
  const competenciaAtual = await p.getByLabel('Mês da pesquisa').inputValue();
  await abrir();
  await p.getByRole('alert').filter({ hasText: 'Já existe uma pesquisa' }).waitFor();
  const [ano, mes] = competenciaAtual.split('-').map(Number);
  const mesNovo = new Date(Date.UTC(ano, mes - 3, 1)).toISOString().slice(0, 7);
  await p.getByLabel('Mês da pesquisa').fill(mesNovo);
  await abrir();
  await p.getByRole('status').filter({ hasText: 'Pesquisa aberta no portal' }).waitFor();
  const pendencias = p.getByRole('complementary', { name: 'Pesquisas sem resposta' });
  await pendencias.getByText(mesNovo, { exact: true }).waitFor();

  await p.getByRole('button', { name: /sair$/i }).click();
  await entrar('bruna@mormarcas.com.br');
  await p.getByRole('link', { name: 'Feedback', exact: true }).click();
  await p.getByRole('button', { name: '9', exact: true }).click();
  await p.getByRole('button', { name: 'Enviar nota' }).click();
  await p.getByText(mesNovo + ' · quanto você nos indicaria', { exact: true }).waitFor();
  await p.getByRole('button', { name: '10', exact: true }).click();
  await p.getByLabel('Quer escrever algo?').fill('Feedback de teste da pesquisa nova');
  await p.getByRole('button', { name: 'Enviar nota' }).click();
  await p.getByText('Feedback de teste da pesquisa nova', { exact: false }).waitFor();
  assert.equal(await p.getByRole('button', { name: 'Enviar nota' }).count(), 0);
  assert.equal(await p.getByRole('button', { name: 'Nova pesquisa' }).count(), 0);
  assert.equal(await p.getByRole('button', { name: 'Testar pesquisa' }).count(), 0);

  await p.getByRole('button', { name: /sair$/i }).click();
  await entrar('layana@astartstudio.com.br');
  await feedbacks();
  await p.getByText('Feedback de teste da pesquisa nova', { exact: false }).waitFor();
  assert.equal(await pendencias.getByText(mesNovo, { exact: true }).count(), 0);
  assert.equal(fora.filter((u) => new URL(u).hostname.endsWith('supabase.co')).length, 0);
  console.log('NPS: criação, duplicata, portal, nota e retorno ao painel OK (dados de exemplo).');
} finally {
  await navegador.close();
}
