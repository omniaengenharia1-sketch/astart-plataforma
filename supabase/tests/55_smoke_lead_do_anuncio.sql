-- =============================================================================
-- Smoke da 0092 — o lead do anuncio cai sozinho no comercial.
--
-- A dona: "eu queria conectar o CRM do sistema nas campanhas do Meta e do
-- Google [...] ai chega um lead pra mim, dai ele vai direto pro sistema, o
-- sistema registra esse lead".
--
-- O que este arquivo cobra:
--
--   1. o lead chega e vira cartao no funil, com CAMPANHA e ANUNCIO guardados
--      — sem eles "qual anuncio me trouxe cliente que fechou" nao tem
--      resposta, e e essa pergunta que decide onde por dinheiro no mes
--      seguinte;
--   2. O QUE JUSTIFICA O ARQUIVO (A): o MESMO lead chegando duas vezes nao
--      cria dois cartoes. O Google escreve, com estas palavras, que "a single
--      lead is not guaranteed to be delivered exactly once" — duplicata nao e
--      hipotese, e o caso normal, e duplicata no funil e a pessoa recebendo
--      duas mensagens de boas-vindas;
--   3. O QUE JUSTIFICA O ARQUIVO (B): quando criar o cartao FALHA, o registro
--      do que chegou SOBREVIVE, com o motivo escrito. Sem isso a transacao
--      inteira volta atras e o lead desaparece sem deixar rastro — e lead
--      perdido nao reclama;
--   4. lead de TESTE entra na caixa e NAO no funil: o botao "enviar dados de
--      teste" do Google manda nome e e-mail de mentira;
--   5. apagar o cartao do funil nao apaga o registro de que o Google mandou;
--   6. lead sem id do provedor e recusado — sem ele nao ha como deduplicar;
--   7. e o que e do service role nao fica aberto para o navegador.
--
-- O 2 e o 3 sao os que justificam o arquivo.
-- =============================================================================
\set ON_ERROR_STOP on

create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('teste.uid', true), '')::uuid
$$;
create or replace function public.afirma(p_ok boolean, p_oque text)
returns void language plpgsql as $$
begin if p_ok is not true then raise exception 'FALHOU: %', p_oque; end if; end $$;

insert into auth.users (id, email) values
  ('10000000-0000-0000-0000-000000000001', 'layana@astartstudio.com.br'),
  ('20000000-0000-0000-0000-00000000000a', 'bruna@clientea.com.br');
insert into public.perfis (user_id, nome, papel, ativo, email) values
  ('10000000-0000-0000-0000-000000000001', 'Layana', 'admin', true, 'layana@astartstudio.com.br');

insert into public.clientes (id, nome, slug, fuso_horario) values
  ('20000000-0000-0000-0000-00000000bbbb', 'Cliente A', 'cliente-a', 'America/Sao_Paulo');
insert into public.clientes_usuarios (user_id, cliente_id, nome, email, papel_cliente) values
  ('20000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000bbbb',
   'Bruna','bruna@clientea.com.br','principal');

-- A carga que o Google manda. Os ids vem como NUMERO nos exemplos da
-- documentacao; quem converte para texto e a Edge Function (e ha teste de
-- unidade para isso em `_shared/lead-google.test.ts`), e aqui eles chegam ja
-- como texto, que e o contrato desta funcao.
--
-- Vai num `set_config` e nao num `\set` do psql: variavel do psql NAO e
-- substituida dentro de `$$ ... $$`, e o bloco `do` abaixo e dollar-quoted.
select set_config('teste.carga', $carga${
  "lead_id": "LEAD-1",
  "form_id": "987654321",
  "campaign_id": "1234567890",
  "gcl_id": "Cj0KCQexemplo",
  "creative_id": "66",
  "user_column_data": [
    {"column_id": "FULL_NAME",    "string_value": "Zilda Souza"},
    {"column_id": "EMAIL",        "string_value": "zilda@exemplo.com"},
    {"column_id": "PHONE_NUMBER", "string_value": "+55 (31) 99999-0000"}
  ]
}$carga$, false);

-- ---------------------------------------------------------------------------
-- 1. O LEAD CHEGA E VIRA CARTAO, COM DE ONDE VEIO
--
-- Quem chama e a Edge Function, pelo service role. A equipe nao chama isto.
-- ---------------------------------------------------------------------------
set role service_role;

do $$
declare
  v_r     jsonb;
  v_lead  uuid;
  v_sonda uuid;
begin
  v_r := public.registrar_lead_de_anuncio(
    p_origem => 'google', p_externo_id => 'LEAD-1',
    p_carga => current_setting('teste.carga')::jsonb,
    p_nome => 'Zilda Souza', p_whatsapp => '+55 (31) 99999-0000',
    p_email => 'zilda@exemplo.com', p_empresa => 'Doces da Zilda',
    p_campanha => '1234567890', p_formulario => '987654321',
    p_anuncio => '66', p_clique => 'Cj0KCQexemplo', p_teste => false);

  perform public.afirma((v_r->>'novo')::boolean, 'o primeiro lead nao foi tratado como novo');
  perform public.afirma(v_r->>'erro' is null, 'o primeiro lead deu erro: ' || coalesce(v_r->>'erro', ''));

  v_lead := (v_r->>'lead')::uuid;
  perform public.afirma(v_lead is not null, 'o lead chegou e nao virou cartao no funil');

  -- A primeira etapa do funil, comparada com uma linha-sonda que nasce pelo
  -- DEFAULT da coluna, e nao com o nome escrito a mao aqui: o nome das etapas
  -- ja mudou uma vez (a 0025 tinha treze, hoje sao seis), e um teste que
  -- repete o nome passa a cobrar a etapa velha sem ninguem notar.
  insert into public.leads (nome) values ('sonda da etapa') returning id into v_sonda;
  perform public.afirma(
    (select etapa from public.leads where id = v_lead)
      = (select etapa from public.leads where id = v_sonda),
    'o lead do anuncio nao nasceu na primeira etapa do funil');
  delete from public.leads where id = v_sonda;
  perform public.afirma(
    (select nome from public.leads where id = v_lead) = 'Zilda Souza',
    'o nome do lead nao chegou');
  -- O telefone sai com pontuacao do Google e tem de ficar so em digitos: e
  -- assim que o resto do sistema monta link de WhatsApp.
  perform public.afirma(
    (select whatsapp from public.leads where id = v_lead) = '5531999990000',
    'o telefone ficou com pontuacao e nao vai montar link de WhatsApp');
  perform public.afirma(
    (select notas from public.leads where id = v_lead) like '%zilda@exemplo.com%',
    'o e-mail do lead foi jogado fora — e com ele que se responde quem veio '
    'do formulario');

  -- ISTO e o que faz campanha valer a pena medir.
  perform public.afirma(
    (select anuncio_origem from public.leads where id = v_lead) = 'google',
    'nao da para saber de qual anunciante veio o lead');
  perform public.afirma(
    (select campanha_id from public.leads where id = v_lead) = '1234567890',
    'a campanha nao ficou guardada');
  perform public.afirma(
    (select formulario_id from public.leads where id = v_lead) = '987654321',
    'o formulario nao ficou guardado');
  perform public.afirma(
    (select anuncio_id from public.leads where id = v_lead) = '66',
    'o anuncio nao ficou guardado — e ele que responde "qual anuncio fechou"');
  perform public.afirma(
    (select clique_id from public.leads where id = v_lead) = 'Cj0KCQexemplo',
    'o gclid nao ficou guardado, e nao da para guardar depois');

  -- A carga crua, inteira, continua na caixa de entrada.
  perform public.afirma(
    (select carga from public.leads_recebidos where externo_id = 'LEAD-1')
      = current_setting('teste.carga')::jsonb,
    'a carga crua do Google nao foi guardada como chegou');
  perform public.afirma(
    (select lead_id from public.leads_recebidos where externo_id = 'LEAD-1') = v_lead,
    'a linha da caixa de entrada nao aponta para o cartao que ela criou');
end $$;

-- ---------------------------------------------------------------------------
-- 2. O MESMO LEAD DUAS VEZES NAO CRIA DOIS CARTOES
--
-- O Google diz que pode entregar o mesmo lead mais de uma vez. Isto aqui e o
-- que impede a pessoa de receber duas mensagens de boas-vindas.
-- ---------------------------------------------------------------------------
do $$
declare
  v_r     jsonb;
  v_antes uuid;
begin
  select lead_id into v_antes from public.leads_recebidos where externo_id = 'LEAD-1';

  -- O reenvio pode vir com dados LEVEMENTE diferentes; nem por isso vira
  -- outro lead. Quem decide e o `lead_id`.
  v_r := public.registrar_lead_de_anuncio(
    p_origem => 'google', p_externo_id => 'LEAD-1',
    p_carga => '{"lead_id":"LEAD-1","reenvio":true}'::jsonb,
    p_nome => 'Zilda S.', p_whatsapp => '5531999990000', p_teste => false);

  perform public.afirma(not (v_r->>'novo')::boolean,
    'o reenvio foi tratado como lead novo');
  perform public.afirma((v_r->>'lead')::uuid = v_antes,
    'o reenvio nao devolveu o mesmo cartao de antes');
  perform public.afirma(
    (select count(*) from public.leads where anuncio_origem = 'google') = 1,
    'o reenvio criou um SEGUNDO cartao — a pessoa recebe duas mensagens de '
    'boas-vindas e o funil mente o numero de leads');
  perform public.afirma(
    (select count(*) from public.leads_recebidos where externo_id = 'LEAD-1') = 1,
    'o reenvio duplicou a linha da caixa de entrada');
  -- O reenvio nao reescreve o que ja estava: o primeiro registro e o que
  -- valeu, e sobrescrever esconderia qual carga gerou o cartao.
  perform public.afirma(
    (select carga->>'reenvio' from public.leads_recebidos where externo_id = 'LEAD-1')
      is null,
    'o reenvio sobrescreveu a carga do primeiro envio');
end $$;

-- ---------------------------------------------------------------------------
-- 3. QUANDO CRIAR O CARTAO FALHA, O REGISTRO DO QUE CHEGOU SOBREVIVE
--
-- Este e o caso que o `begin/exception` da funcao existe para atender, e e o
-- unico jeito de prova-lo: forcar o insert em `leads` a falhar.
--
-- Sem o exception a transacao inteira volta atras, a caixa de entrada fica
-- vazia, e o lead desaparece sem deixar rastro — a Edge Function devolveria
-- 200 (que e o certo, porque reenviar bateria no mesmo bug) e ninguem nunca
-- saberia que alguem preencheu o formulario.
-- ---------------------------------------------------------------------------
reset role;

create or replace function public.tg_faz_lead_falhar()
returns trigger language plpgsql as $$
begin
  raise exception 'sabotagem do teste: o insert em leads quebrou';
end $$;

create trigger leads_sabotagem before insert on public.leads
  for each row execute function public.tg_faz_lead_falhar();

set role service_role;

do $$
declare v_r jsonb;
begin
  v_r := public.registrar_lead_de_anuncio(
    p_origem => 'google', p_externo_id => 'LEAD-QUEBRA',
    p_carga => '{"lead_id":"LEAD-QUEBRA"}'::jsonb,
    p_nome => 'Quem Preencheu', p_whatsapp => '5531988887777');

  perform public.afirma(v_r->>'lead' is null, 'o cartao foi criado apesar da sabotagem');
  perform public.afirma(v_r->>'erro' is not null,
    'a falha passou calada: a funcao devolveu sucesso sem ter criado nada');

  perform public.afirma(
    exists (select 1 from public.leads_recebidos where externo_id = 'LEAD-QUEBRA'),
    'a caixa de entrada voltou atras junto com a falha — o lead desapareceu '
    'sem deixar rastro, que e exatamente o que esta funcao promete nao fazer');
  perform public.afirma(
    (select erro from public.leads_recebidos where externo_id = 'LEAD-QUEBRA')
      like '%sabotagem do teste%',
    'o motivo da falha nao ficou escrito na linha — falha silenciosa e proibida');
  perform public.afirma(
    (select carga->>'lead_id' from public.leads_recebidos where externo_id = 'LEAD-QUEBRA')
      = 'LEAD-QUEBRA',
    'a carga nao ficou guardada, e sem ela nao da para recuperar o lead a mao');
end $$;

reset role;
drop trigger leads_sabotagem on public.leads;
drop function public.tg_faz_lead_falhar();
set role service_role;

-- ---------------------------------------------------------------------------
-- 4. LEAD DE TESTE NAO ENTRA NO FUNIL
-- ---------------------------------------------------------------------------
do $$
declare v_r jsonb;
begin
  v_r := public.registrar_lead_de_anuncio(
    p_origem => 'google', p_externo_id => 'LEAD-TESTE',
    p_carga => '{"lead_id":"LEAD-TESTE","is_test":true}'::jsonb,
    p_nome => 'Test Lead', p_email => 'test@example.com', p_teste => true);

  perform public.afirma((v_r->>'novo')::boolean, 'o lead de teste nao foi registrado');
  perform public.afirma(v_r->>'lead' is null,
    'o lead de TESTE virou cartao no funil — sujeira que alguem tem de limpar');
  perform public.afirma((v_r->>'teste')::boolean, 'a resposta nao diz que era teste');
  perform public.afirma(
    (select teste from public.leads_recebidos where externo_id = 'LEAD-TESTE'),
    'a linha da caixa de entrada nao ficou marcada como teste');
  perform public.afirma(
    not exists (select 1 from public.leads where nome = 'Test Lead'),
    'o nome de mentira do envio de teste apareceu no comercial');
end $$;

-- ---------------------------------------------------------------------------
-- 5. APAGAR O CARTAO NAO APAGA O REGISTRO DE QUE O GOOGLE MANDOU
--
-- Ela vai apagar o lead de teste que escapar para o funil. O registro de que
-- chegou algo naquela hora tem de ficar, senao a pergunta "o Google esta
-- mandando?" nao tem resposta.
-- ---------------------------------------------------------------------------
do $$
declare v_lead uuid;
begin
  select lead_id into v_lead from public.leads_recebidos where externo_id = 'LEAD-1';
  delete from public.leads where id = v_lead;

  perform public.afirma(
    exists (select 1 from public.leads_recebidos where externo_id = 'LEAD-1'),
    'apagar o cartao levou embora o registro do que chegou');
  perform public.afirma(
    (select lead_id from public.leads_recebidos where externo_id = 'LEAD-1') is null,
    'a linha da caixa de entrada aponta para um cartao que nao existe mais');
end $$;

-- ---------------------------------------------------------------------------
-- 6. O QUE E RECUSADO
-- ---------------------------------------------------------------------------
do $$
declare ok boolean;
begin
  ok := false;
  begin
    perform public.registrar_lead_de_anuncio(
      p_origem => 'google', p_externo_id => '  ', p_carga => '{}'::jsonb);
  exception when others then ok := true;
  end;
  perform public.afirma(ok,
    'lead sem id do provedor foi aceito — e sem ele cada reenvio cria um cartao');

  ok := false;
  begin
    perform public.registrar_lead_de_anuncio(
      p_origem => 'tiktok', p_externo_id => 'X-1', p_carga => '{}'::jsonb);
  exception when others then ok := true;
  end;
  perform public.afirma(ok, 'origem de anuncio desconhecida foi aceita');
end $$;

-- ---------------------------------------------------------------------------
-- 7. O QUE E DO SERVICE ROLE NAO FICA ABERTO PARA O NAVEGADOR
-- ---------------------------------------------------------------------------
reset role;

do $$
begin
  perform public.afirma(
    not has_function_privilege('authenticated',
      'public.registrar_lead_de_anuncio(text, text, jsonb, text, text, text, text, '
      'text, text, text, text, boolean)', 'execute'),
    'quem esta logado no navegador pode criar lead como se fosse o Google');
  perform public.afirma(
    not has_function_privilege('anon',
      'public.registrar_lead_de_anuncio(text, text, jsonb, text, text, text, text, '
      'text, text, text, text, boolean)', 'execute'),
    'anon pode encher o funil de lead falso');

  -- A chave do webhook: quem le e so o service role. `authenticated` aqui
  -- seria entregar a chave a quem estiver logado, e quem esta logado e o
  -- navegador.
  perform public.afirma(
    not has_function_privilege('authenticated', 'public.chave_do_lead_google()', 'execute'),
    'a chave do webhook do Google esta legivel pelo navegador');
  perform public.afirma(
    not has_function_privilege('anon', 'public.chave_do_lead_google()', 'execute'),
    'anon le a chave do webhook do Google');

  perform public.afirma(
    not has_table_privilege('anon', 'public.leads_recebidos', 'select'),
    'anon le a caixa de entrada dos leads');
  perform public.afirma(
    (select relrowsecurity from pg_class where oid = 'public.leads_recebidos'::regclass),
    'a caixa de entrada esta sem RLS');
end $$;

-- A equipe LE o que chegou (a regra do CRM e `usuario_ativo`), e o cliente nao.
set role authenticated;
select set_config('teste.uid', '10000000-0000-0000-0000-000000000001', false);

do $$
begin
  perform public.afirma(
    (select count(*) from public.leads_recebidos) >= 3,
    'a equipe nao consegue ver o que chegou do anuncio');
  perform public.afirma(
    jsonb_array_length(public.leads_recebidos_recentes()) >= 3,
    'a lista de "o que chegou" voltou vazia para a equipe');
end $$;

select set_config('teste.uid', '20000000-0000-0000-0000-00000000000a', false);

do $$
begin
  perform public.afirma(
    (select count(*) from public.leads_recebidos) = 0,
    'o CLIENTE esta vendo os leads que chegaram do anuncio');
  perform public.afirma(
    public.leads_recebidos_recentes() is null,
    'a lista de "o que chegou" respondeu para o cliente');
end $$;

reset role;
select 'ok 55_smoke_lead_do_anuncio' as resultado;
