/**
 * Teste de unidade da leitura do corpo que o Google Ads manda.
 *
 * O que se cobra aqui é COMPORTAMENTO que passa pelos tipos sem reclamar:
 *
 *   1. `user_column_data` é lista de pares, e a ordem das perguntas do
 *      formulário não pode mudar para onde o telefone vai;
 *   2. id que chega como NÚMERO tem de cair na mesma linha do que chega como
 *      texto — senão metade dos leads fica sem campanha e "qual anúncio me
 *      trouxe cliente" volta a não ter resposta;
 *   3. lead de teste reconhecido, para não virar cartão no funil;
 *   4. a comparação da chave não vaza pelo relógio.
 *
 * Roda com:  deno test --allow-env supabase/functions/_shared/lead-google.test.ts
 */
import { assert, assertEquals } from 'jsr:@std/assert@1';

import { ehTeste, igualSemVazar, lerCampos, lerLeadDoGoogle, nomeDe, texto } from './lead-google.ts';

Deno.test('id numerico e id em texto dao o mesmo valor', () => {
  assertEquals(texto(123456), '123456');
  assertEquals(texto('123456'), '123456');
  assertEquals(texto('  123456  '), '123456');
  assertEquals(texto(''), null);
  assertEquals(texto('   '), null);
  assertEquals(texto(null), null);
  assertEquals(texto(undefined), null);
  assertEquals(texto({}), null);
  // NaN e Infinity viriam de JSON malformado; virar "NaN" no banco seria pior
  // que vir vazio, porque pareceria um id de verdade.
  assertEquals(texto(Number.NaN), null);
  assertEquals(texto(Number.POSITIVE_INFINITY), null);
});

Deno.test('campos sao lidos por nome, nao por posicao', () => {
  const naOrdemA = lerCampos([
    { column_id: 'FULL_NAME', string_value: 'Zilda Souza' },
    { column_id: 'PHONE_NUMBER', string_value: '+5531999990000' },
    { column_id: 'EMAIL', string_value: 'zilda@exemplo.com' },
  ]);
  // A MESMA carga com as perguntas reordenadas, que é o que acontece quando
  // ela mexe no formulário.
  const naOrdemB = lerCampos([
    { column_id: 'EMAIL', string_value: 'zilda@exemplo.com' },
    { column_id: 'FULL_NAME', string_value: 'Zilda Souza' },
    { column_id: 'PHONE_NUMBER', string_value: '+5531999990000' },
  ]);
  assertEquals(naOrdemA, naOrdemB);
  assertEquals(naOrdemA.PHONE_NUMBER, '+5531999990000');
});

Deno.test('column_id em minuscula tambem e lido', () => {
  const c = lerCampos([{ column_id: 'phone_number', string_value: '+5531988887777' }]);
  assertEquals(c.PHONE_NUMBER, '+5531988887777');
});

Deno.test('carga sem user_column_data nao explode', () => {
  assertEquals(lerCampos(undefined), {});
  assertEquals(lerCampos(null), {});
  assertEquals(lerCampos('nao e lista'), {});
  assertEquals(lerCampos([{ string_value: 'sem id' }, { column_id: 'EMAIL' }]), {});
});

Deno.test('nome: inteiro, ou primeiro mais ultimo', () => {
  assertEquals(nomeDe({ FULL_NAME: 'Zilda Souza' }), 'Zilda Souza');
  assertEquals(nomeDe({ FIRST_NAME: 'Zilda', LAST_NAME: 'Souza' }), 'Zilda Souza');
  assertEquals(nomeDe({ FIRST_NAME: 'Zilda' }), 'Zilda');
  assertEquals(nomeDe({ EMAIL: 'z@exemplo.com' }), null);
});

Deno.test('lead de teste e reconhecido, booleano ou texto', () => {
  assert(ehTeste(true));
  assert(ehTeste('true'));
  assert(ehTeste('TRUE'));
  assert(!ehTeste(false));
  assert(!ehTeste('false'));
  // Ausente NAO e prova de lead de verdade, mas e tudo que da para saber daqui.
  assert(!ehTeste(undefined));
});

Deno.test('a carga de exemplo do Google vira um lead completo', () => {
  const lead = lerLeadDoGoogle({
    lead_id: 'LEAD-1',
    api_version: '1.0',
    form_id: 987654321,
    campaign_id: 1234567890,
    gcl_id: 'Cj0KCQexemplo',
    adgroup_id: 55,
    creative_id: 66,
    is_test: false,
    google_key: 'nao-e-para-aparecer-no-lead',
    user_column_data: [
      { column_id: 'FULL_NAME', string_value: 'Zilda Souza' },
      { column_id: 'EMAIL', string_value: 'zilda@exemplo.com' },
      { column_id: 'PHONE_NUMBER', string_value: '+5531999990000' },
      { column_id: 'COMPANY_NAME', string_value: 'Doces da Zilda' },
    ],
  });

  assertEquals(lead.externoId, 'LEAD-1');
  assertEquals(lead.nome, 'Zilda Souza');
  assertEquals(lead.email, 'zilda@exemplo.com');
  assertEquals(lead.telefone, '+5531999990000');
  assertEquals(lead.empresa, 'Doces da Zilda');
  assertEquals(lead.campanha, '1234567890');
  assertEquals(lead.formulario, '987654321');
  // O anuncio vence o grupo: e ele que responde "qual anuncio".
  assertEquals(lead.anuncio, '66');
  assertEquals(lead.clique, 'Cj0KCQexemplo');
  assertEquals(lead.teste, false);
});

Deno.test('sem creative_id, o grupo serve', () => {
  const lead = lerLeadDoGoogle({ lead_id: 'LEAD-2', adgroup_id: 55 });
  assertEquals(lead.anuncio, '55');
});

Deno.test('lead sem lead_id e reconhecido como tal', () => {
  assertEquals(lerLeadDoGoogle({}).externoId, null);
  assertEquals(lerLeadDoGoogle({ lead_id: '  ' }).externoId, null);
});

Deno.test('o e-mail de trabalho serve quando nao ha e-mail pessoal', () => {
  const lead = lerLeadDoGoogle({
    lead_id: 'LEAD-3',
    user_column_data: [{ column_id: 'WORK_EMAIL', string_value: 'contato@doceria.com' }],
  });
  assertEquals(lead.email, 'contato@doceria.com');
});

Deno.test('a chave e comparada sem vazar pelo relogio', () => {
  assert(igualSemVazar('chave-secreta', 'chave-secreta'));
  assert(!igualSemVazar('chave-secreta', 'chave-secretb'));
  // Tamanho diferente sai na hora, e isto nao e vazamento: o tamanho de um
  // segredo nao e o segredo.
  assert(!igualSemVazar('chave-secreta', 'chave'));
  assert(!igualSemVazar('', 'chave-secreta'));
  // Acento: a comparacao e byte a byte, e dois textos iguais em UTF-8 batem.
  assert(igualSemVazar('ação', 'ação'));
});
