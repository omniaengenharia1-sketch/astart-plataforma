-- =============================================================================
-- Smoke da 0091 — mais de uma pessoa no compromisso, e o convite por e-mail.
--
-- A dona: "as vezes na captacao vai eu e a Raquel. [...] Se eu coloco eu e a
-- Raquel, aí eu quero que mande um invite para o e-mail dela".
--
-- O que este arquivo cobra:
--
--   1. duas pessoas entram no mesmo compromisso, e `responsavel_id` continua
--      preenchido com a primeira — o campo antigo e lido por outras funcoes
--      e nao pode virar nulo de surpresa;
--   2. O QUE JUSTIFICA O ARQUIVO: o convite entra na fila para a OUTRA
--      pessoa e NAO para quem criou. Quem criou ja tem o compromisso na
--      propria Agenda Google pela ponte, e convite do que a gente mesma
--      marcou e ruido que ensina a ignorar e-mail;
--   3. o cliente so recebe se ela marcar, e quem recebe e o contato
--      PRINCIPAL — nao o e-mail de cobranca, que costuma ser o contador;
--   4. mudar a HORA manda convite novo, com `sequencia` MAIOR. Calendario
--      ignora atualizacao com numero igual, e a pessoa ficaria com o horario
--      velho sem nenhum aviso;
--   5. mudar so a observacao NAO manda nada: e-mail demais ensina a ignorar
--      e-mail;
--   6. apagar manda CANCELAMENTO, e a linha da fila SOBREVIVE ao apagar — se
--      ela fosse junto, a pessoa ficaria com o evento na agenda para sempre;
--   7. a fila desiste na terceira tentativa e fica visivel, em vez de tentar
--      para sempre em silencio;
--   8. e quem nao e da equipe nao mexe nisso.
--
-- O 2 e o 6 sao os que justificam o arquivo.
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
  ('10000000-0000-0000-0000-000000000002', 'raquel@astartstudio.com.br'),
  ('20000000-0000-0000-0000-00000000000a', 'bruna@clientea.com.br');
insert into public.perfis (user_id, nome, papel, ativo, email) values
  ('10000000-0000-0000-0000-000000000001', 'Layana', 'admin',    true, 'layana@astartstudio.com.br'),
  ('10000000-0000-0000-0000-000000000002', 'Raquel', 'operacao', true, 'raquel@astartstudio.com.br');

insert into public.clientes (id, nome, slug, fuso_horario) values
  ('20000000-0000-0000-0000-00000000bbbb', 'Dona Zilda', 'dona-zilda', 'America/Sao_Paulo');

-- Dois contatos: o financeiro (o contador) e o principal. O convite tem de
-- ir para o PRINCIPAL.
insert into public.clientes_usuarios (user_id, cliente_id, nome, email, papel_cliente) values
  ('20000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-00000000bbbb',
   'Bruna','bruna@clientea.com.br','principal');
insert into auth.users (id, email) values
  ('20000000-0000-0000-0000-00000000000c', 'contador@escritorio.com.br');
insert into public.clientes_usuarios (user_id, cliente_id, nome, email, papel_cliente) values
  ('20000000-0000-0000-0000-00000000000c','20000000-0000-0000-0000-00000000bbbb',
   'Contador','contador@escritorio.com.br','financeiro');

set role authenticated;
select set_config('teste.uid', '10000000-0000-0000-0000-000000000001', false);

do $$
declare
  v_k    uuid;
  v_n    int;
  v_seq  int;
  ok     boolean;
begin
  -- 1. DUAS PESSOAS ---------------------------------------------------------
  v_k := public.criar_compromisso(
    'Captação na casa da Dona Zilda',
    (current_date + 3)::timestamptz + interval '15 hours',
    p_cliente => '20000000-0000-0000-0000-00000000bbbb',
    p_pessoas => array['10000000-0000-0000-0000-000000000001'::uuid,
                       '10000000-0000-0000-0000-000000000002'::uuid],
    p_convidar_cliente => true);

  perform public.afirma(
    (select count(*) from public.compromisso_pessoas where compromisso_id = v_k) = 2,
    'as duas pessoas tinham de entrar no compromisso');
  perform public.afirma(
    (select responsavel_id from public.compromissos where id = v_k) is not null,
    'o responsavel_id antigo ficou nulo — outras funcoes ainda leem ele');

  -- 2. O CONVITE VAI PARA A OUTRA, E NAO PARA QUEM CRIOU --------------------
  perform public.afirma(
    exists (select 1 from public.convites_agenda
             where compromisso_id = v_k and destino_email = 'raquel@astartstudio.com.br'
               and acao = 'convite'),
    'a Raquel NAO foi convidada — é exatamente o que a dona pediu');
  perform public.afirma(
    not exists (select 1 from public.convites_agenda
                 where compromisso_id = v_k and destino_email = 'layana@astartstudio.com.br'),
    'quem criou recebeu convite do proprio compromisso');

  -- 3. O CLIENTE, e o contato CERTO ------------------------------------------
  perform public.afirma(
    exists (select 1 from public.convites_agenda
             where compromisso_id = v_k and destino_email = 'bruna@clientea.com.br'
               and quem = 'cliente'),
    'o contato principal do cliente nao foi convidado');
  perform public.afirma(
    not exists (select 1 from public.convites_agenda
                 where compromisso_id = v_k and destino_email = 'contador@escritorio.com.br'),
    'o convite foi para o contador — contador nao precisa saber a hora da captação');

  select count(*) into v_n from public.convites_agenda where compromisso_id = v_k;
  perform public.afirma(v_n = 2, format('deveriam ser dois convites, foram %s', v_n));

  -- 4. MUDAR A HORA MANDA DE NOVO, COM SEQUENCIA MAIOR ----------------------
  select max(sequencia) into v_seq from public.convites_agenda where compromisso_id = v_k;

  perform public.editar_compromisso(
    v_k, p_quando => (current_date + 3)::timestamptz + interval '17 hours');

  perform public.afirma(
    (select max(sequencia) from public.convites_agenda where compromisso_id = v_k) > v_seq,
    'mudar a hora nao subiu a sequencia — o calendario ignoraria a correção '
    'e a pessoa ficaria com o horario velho');
  perform public.afirma(
    (select count(*) from public.convites_agenda
      where compromisso_id = v_k and destino_email = 'raquel@astartstudio.com.br') = 2,
    'a Raquel nao recebeu o convite corrigido');

  -- 5. MUDAR SO A OBSERVACAO NAO MANDA NADA ---------------------------------
  select count(*) into v_n from public.convites_agenda where compromisso_id = v_k;
  perform public.editar_compromisso(v_k, p_observacao => 'levar o rebatedor');
  perform public.afirma(
    (select count(*) from public.convites_agenda where compromisso_id = v_k) = v_n,
    'mexer na observacao interna mandou e-mail para todo mundo');

  -- 6. APAGAR MANDA CANCELAMENTO, E ELE SOBREVIVE ---------------------------
  perform public.apagar_compromisso(v_k);

  perform public.afirma(
    not exists (select 1 from public.compromissos where id = v_k),
    'o compromisso nao foi apagado');
  perform public.afirma(
    (select count(*) from public.convites_agenda
      where compromisso_id = v_k and acao = 'cancelamento') = 2,
    'o cancelamento nao saiu para as duas pessoas convidadas');
  perform public.afirma(
    (select count(*) from public.convites_agenda where compromisso_id = v_k) >= 4,
    'a fila foi junto com o compromisso — quem foi convidado ficaria com o '
    'evento na agenda para sempre');
  -- E ele leva o que precisa para montar o .ics sem o compromisso existir.
  perform public.afirma(
    (select titulo from public.convites_agenda
      where compromisso_id = v_k and acao = 'cancelamento' limit 1)
      = 'Captação na casa da Dona Zilda',
    'o cancelamento nao guardou o titulo, e nao ha mais de onde ler');
end $$;

-- ---------------------------------------------------------------------------
-- 7. A FILA DESISTE NA TERCEIRA E FICA VISIVEL
-- ---------------------------------------------------------------------------
reset role;
do $$
declare v_id uuid;
begin
  select id into v_id from public.convites_agenda limit 1;
  perform public.convite_de_agenda_falhou(v_id, 'caiu a rede');
  perform public.afirma(
    (select status from public.convites_agenda where id = v_id) = 'na_fila',
    'uma falha de rede ja tirou o convite da fila');
  perform public.convite_de_agenda_falhou(v_id, 'caiu de novo');
  perform public.convite_de_agenda_falhou(v_id, 'e de novo');
  perform public.afirma(
    (select status from public.convites_agenda where id = v_id) = 'falhou',
    'a fila continua tentando depois da terceira — fila que tenta para sempre '
    'e fila que ninguem olha');
  perform public.afirma(
    (select erro from public.convites_agenda where id = v_id) = 'e de novo',
    'o motivo da ultima falha nao ficou gravado');
  perform public.afirma(
    not exists (select 1 from jsonb_array_elements(
                  public.convites_de_agenda_para_enviar()) x
                 where (x->>'id')::uuid = v_id),
    'o que desistiu continua sendo servido para o enviador');
end $$;

-- ---------------------------------------------------------------------------
-- 8. QUEM NAO E DA EQUIPE NAO MEXE
-- ---------------------------------------------------------------------------
set role authenticated;
select set_config('teste.uid', '20000000-0000-0000-0000-00000000000a', false);

do $$
declare ok boolean;
begin
  ok := false;
  begin
    perform public.criar_compromisso('Do cliente', now() + interval '1 day');
  exception when others then ok := true;
  end;
  perform public.afirma(ok, 'o cliente marcou compromisso na agenda da agência');

  perform public.afirma(
    not has_function_privilege('authenticated',
      'public.convites_de_agenda_para_enviar(integer)', 'execute'),
    'a equipe pode puxar a fila de envio — isso e do service role');
  perform public.afirma(
    not has_function_privilege('anon',
      'public.enfileirar_convites_de_agenda(uuid, text)', 'execute'),
    'anon enfileira convite');
end $$;

reset role;
select 'ok 54_smoke_quem_vai_e_o_convite' as resultado;
