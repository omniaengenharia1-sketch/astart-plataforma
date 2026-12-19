import assert from 'node:assert/strict';
import test from 'node:test';
import { mensagem } from './mensagem.ts';

const id = 'aabbccdd-0000-4000-8000-000000000001';
const aviso = { aviso_id: id, tarefa_id: id, titulo: '  Preparar\n o carrossel ', prazo: '2026-12-21' };
test('modelo e link recebem somente os parâmetros previstos', () => {
  const m = mensagem(aviso, '5511999999999', 'astart_nova_tarefa');
  assert.equal(m.recipient_type, 'individual');
  assert.equal(m.template.language.code, 'pt_BR');
  assert.deepEqual(m.template.components[0].parameters.map(x => x.text), ['Preparar o carrossel', '21/12/2026']);
  assert.equal(m.template.components[1].parameters[0].text, id);
});
test('sem prazo não inventa uma data', () => {
  assert.equal(mensagem({...aviso, prazo:null},'5511999999999','astart_nova_tarefa').template.components[0].parameters[1].text, 'sem prazo definido');
});
test('rejeita destino fora do formato e sufixo que não seja UUID', () => {
  assert.throws(() => mensagem(aviso, '+55 11999999999', 'astart_nova_tarefa'));
  assert.throws(() => mensagem({...aviso, tarefa_id:'https://example.com'},'5511999999999','astart_nova_tarefa'));
});
