export const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export interface Aviso { aviso_id: string; tarefa_id: string; titulo: string; prazo: string | null }

/** O modelo retém a origem fixa do app; o único sufixo possível é um UUID. */
export function mensagem(a: Aviso, telefone: string, modelo: string) {
  if (!UUID.test(a.tarefa_id) || !/^55\d{10,11}$/.test(telefone)) {
    throw new Error('Dados do aviso inválidos.');
  }
  const titulo = a.titulo.replace(/\s+/gu, ' ').trim();
  if (!titulo) throw new Error('Título vazio.');
  const prazo = /^\d{4}-\d{2}-\d{2}$/.test(a.prazo ?? '')
    ? a.prazo!.split('-').reverse().join('/')
    : 'sem prazo definido';
  return {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: telefone,
    type: 'template',
    template: {
      name: modelo,
      language: { code: 'pt_BR' },
      components: [
        { type: 'body', parameters: [{ type: 'text', text: titulo }, { type: 'text', text: prazo }] },
        { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: a.tarefa_id }] },
      ],
    },
  };
}
