import { createClient } from 'jsr:@supabase/supabase-js@2';
import { mensagem, UUID, type Aviso } from './mensagem.ts';

Deno.serve(async (req: Request) => {
  const env = (name: string) => Deno.env.get(name)?.trim() ?? '';
  if (req.method !== 'POST') return Response.json({ status: 'metodo_invalido' }, { status: 405 });
  const segredo = env('WHATSAPP_TAREFAS_TICK_SECRET');
  if (!segredo || req.headers.get('x-tick-secret') !== segredo) {
    return Response.json({ status: 'nao_autorizado' }, { status: 401 });
  }
  if (env('WHATSAPP_TAREFAS_MODO') !== 'piloto') return Response.json({ status: 'desligado' });

  const pessoa = env('WHATSAPP_TAREFAS_PERFIL_ID');
  const inicio = env('WHATSAPP_TAREFAS_ATIVADO_EM');
  const telefone = env('WHATSAPP_TAREFAS_DESTINO');
  const remetente = env('WHATSAPP_TAREFAS_PHONE_ID');
  const modelo = env('WHATSAPP_TAREFAS_MODELO');
  const versao = env('WHATSAPP_TAREFAS_GRAPH_VERSAO');
  const token = env('WHATSAPP_TAREFAS_TOKEN');
  const sbUrl = env('SUPABASE_URL');
  const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!UUID.test(pessoa) || !/^55\d{10,11}$/.test(telefone) ||
      !/^[0-9]{5,32}$/.test(remetente) || !/^[a-z0-9_]+$/.test(modelo) ||
      !/^v[0-9]+\.0$/.test(versao) || !token || !sbUrl || !serviceKey ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(inicio) ||
      !Number.isFinite(Date.parse(inicio))) {
    return Response.json({ status: 'configuracao_incompleta' }, { status: 503 });
  }

  const sb = createClient(sbUrl, serviceKey, { auth: { persistSession: false } });
  const url = 'https://graph.facebook.com/' + versao + '/' + remetente;
  const headers = { authorization: 'Bearer ' + token, 'content-type': 'application/json' };
  // Não se confia só no ID colado no painel: confirma a identidade do
  // remetente ANTES de reservar ou publicar. O piloto só pode enviar pelo 4550.
  try {
    const r = await fetch(url + '?fields=display_phone_number', {
      headers, signal: AbortSignal.timeout(5_000), redirect: 'error',
    });
    const numero: unknown = r.ok ? (await r.json()).display_phone_number : null;
    if (typeof numero !== 'string' || numero.replace(/\D/g, '') !== env('WHATSAPP_TAREFAS_REMETENTE') ||
        !/^55\d{6,7}4550$/.test(numero.replace(/\D/g, ''))) {
      return Response.json({ status: 'remetente_nao_confirmado' }, { status: 503 });
    }
  } catch {
    return Response.json({ status: 'remetente_nao_confirmado' }, { status: 503 });
  }

  const { data, error } = await sb.rpc('reservar_tarefa_whatsapp', { p_pessoa: pessoa, p_inicio: inicio });
  if (error) return Response.json({ status: 'fila_indisponivel' }, { status: 500 });

  const total = { aceito: 0, rejeitado: 0, incerto: 0, falha_ao_registrar: 0 };
  // Nenhum retry automático: se a Meta receber a chamada e a resposta se
  // perder, o envio fica incerto em vez de disparar o mesmo aviso duas vezes.
  for (const aviso of (data ?? []) as Aviso[]) {
    let estado: 'aceito' | 'rejeitado' | 'incerto' = 'incerto';
    try {
      const r = await fetch(url + '/messages', {
        method: 'POST', headers, signal: AbortSignal.timeout(8_000), redirect: 'error',
        body: JSON.stringify(mensagem(aviso, telefone, modelo)),
      });
      if (r.ok) {
        const resposta = await r.json();
        if (typeof resposta?.messages?.[0]?.id === 'string') estado = 'aceito';
      } else if (r.status >= 400 && r.status < 500 && r.status !== 408) estado = 'rejeitado';
    } catch { /* Sem certeza de entrega: não reenviar. */ }
    const { error: falha } = await sb.from('tarefa_whatsapp_envios')
      .update({ estado, atualizado_em: new Date().toISOString() }).eq('aviso_id', aviso.aviso_id);
    if (falha) total.falha_ao_registrar++;
    total[estado]++;
  }
  return Response.json(total);
});
