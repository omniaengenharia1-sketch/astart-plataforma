-- =============================================================================
-- 0091 — mais de uma pessoa no compromisso, e o convite por e-mail
--
-- A dona: "na agenda, a parte do quem vai, eu preciso selecionar mais de uma
-- pessoa, porque as vezes na captacao vai eu e a Raquel. [...] Se eu coloco eu
-- e a Raquel, aí eu quero que mande um invite para o e-mail dela para ela
-- colocar isso na agenda dela".
--
-- POR QUE O CONVITE NAO SAI PELO GOOGLE
--
-- A ponte com o Google (0079) usa uma CONTA DE SERVICO, e conta de servico nao
-- convida participante: a API recusa `attendees` sem delegacao de dominio, que
-- exige Workspace — e o e-mail da Astart e do cPanel, nao do Workspace. Isso
-- ja estava descoberto e anotado quando a ponte foi feita.
--
-- Entao o convite e um e-mail com anexo `.ics`, que e o que o Gmail, o Outlook
-- e o iPhone abrem com um "adicionar a agenda". A plataforma ja manda e-mail
-- pelo Resend (`avisar-tarefa`, 0067), e esta fila segue o mesmo desenho.
--
-- AS DUAS DECISOES DELA, perguntadas antes de escrever
--
--   · o convite vai para a EQUIPE marcada E para o cliente;
--   · o evento continua indo para a Agenda Google de QUEM CRIOU. Antes ele ia
--     para a agenda do "responsavel", o que significava que marcar a Raquel
--     fazia o compromisso nao aparecer na agenda da propria dona.
--
-- O QUE ESTA TABELA NOVA NAO TEM, de proposito
--
-- `convites_agenda.compromisso_id` NAO tem chave estrangeira. O cancelamento
-- precisa sair DEPOIS de o compromisso ser apagado, e com FK a linha da fila
-- iria junto — a pessoa ficaria com o evento na agenda dela para sempre. Pelo
-- mesmo motivo a fila copia titulo, data e lugar em vez de ler do
-- compromisso: na hora de mandar o cancelamento, nao ha mais de onde ler.
--
-- E a mesma licao da 0085, onde o `on delete set null` de uma chave
-- estrangeira esbarrou num gatilho append-only e travou o apagar inteiro.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. QUEM VAI — agora e lista
-- ---------------------------------------------------------------------------
create table if not exists public.compromisso_pessoas (
  compromisso_id uuid not null references public.compromissos(id) on delete cascade,
  perfil_id      uuid not null references public.perfis(user_id) on delete cascade,
  criado_em      timestamptz not null default now(),
  primary key (compromisso_id, perfil_id)
);

comment on table public.compromisso_pessoas is
  'Quem vai no compromisso. Lista desde a 0091: "as vezes na captacao vai eu e '
  'a Raquel". O `compromissos.responsavel_id` continua preenchido com a '
  'primeira, para o que ainda le ele nao quebrar.';

create index if not exists compromisso_pessoas_perfil_idx
  on public.compromisso_pessoas (perfil_id);

-- O que ja existe vira lista de um.
insert into public.compromisso_pessoas (compromisso_id, perfil_id)
select c.id, c.responsavel_id
  from public.compromissos c
 where c.responsavel_id is not null
on conflict do nothing;

alter table public.compromisso_pessoas enable row level security;
revoke all on public.compromisso_pessoas from anon;
grant select, insert, update, delete on public.compromisso_pessoas to authenticated;
grant all on public.compromisso_pessoas to service_role;

drop policy if exists compromisso_pessoas_equipe on public.compromisso_pessoas;
create policy compromisso_pessoas_equipe on public.compromisso_pessoas
  for all to authenticated
  using (public.usuario_ativo()) with check (public.usuario_edita());

-- ---------------------------------------------------------------------------
-- 2. O CLIENTE TAMBEM RECEBE, quando ela marcar
--
-- Marcado por compromisso, e nao sempre: a agenda tambem guarda reuniao
-- INTERNA sobre um cliente, e convidar o cliente para a conversa sobre ele
-- seria o tipo de erro que nao tem desfazer. A tela mostra para quem vai e
-- deixa desmarcar.
--
-- `versao_convite` e o numero que o `.ics` leva em SEQUENCE. Calendario so
-- aceita uma atualizacao se o numero for MAIOR que o da anterior: sem isso,
-- mudar a hora deixaria o convidado com o horario velho.
-- ---------------------------------------------------------------------------
alter table public.compromissos
  add column if not exists convidar_cliente boolean not null default false;
alter table public.compromissos
  add column if not exists versao_convite integer not null default 0;

comment on column public.compromissos.versao_convite is
  'O SEQUENCE do .ics. Sobe a cada mudanca que importa (titulo, data, lugar); '
  'calendario ignora atualizacao com numero igual ou menor.';

-- ---------------------------------------------------------------------------
-- 3. A FILA DOS CONVITES
-- ---------------------------------------------------------------------------
create table if not exists public.convites_agenda (
  id             uuid primary key default gen_random_uuid(),
  -- Sem FK, de proposito: ver o cabecalho.
  compromisso_id uuid not null,
  acao           text not null check (acao in ('convite', 'cancelamento')),
  sequencia      integer not null default 0,
  -- A cópia do que vai no .ics, porque na hora de cancelar o compromisso
  -- ja nao existe.
  titulo         text not null,
  quando         timestamptz not null,
  termina_em     timestamptz,
  dia_inteiro    boolean not null default false,
  fuso           text not null default 'America/Sao_Paulo',
  local          text,
  observacao     text,
  organizador    text,
  destino_email  text not null,
  destino_nome   text,
  quem           text not null check (quem in ('equipe', 'cliente')),
  status         text not null default 'na_fila'
                 check (status in ('na_fila', 'enviado', 'falhou')),
  tentativas     integer not null default 0,
  erro           text,
  enviado_em     timestamptz,
  criado_em      timestamptz not null default now()
);

-- IDEMPOTENCIA. Duas chamadas seguidas de editar nao podem virar dois e-mails
-- iguais para a mesma pessoa; o que muda de verdade sobe a `sequencia`.
create unique index if not exists convites_agenda_uma_vez
  on public.convites_agenda (compromisso_id, destino_email, acao, sequencia);

create index if not exists convites_agenda_fila_idx
  on public.convites_agenda (criado_em) where status = 'na_fila';

alter table public.convites_agenda enable row level security;
revoke all on public.convites_agenda from anon;
-- A equipe LE (a tela mostra o que saiu e o que falhou) e nao escreve: quem
-- escreve sao as funcoes abaixo.
grant select on public.convites_agenda to authenticated;
grant all on public.convites_agenda to service_role;

drop policy if exists convites_agenda_equipe_le on public.convites_agenda;
create policy convites_agenda_equipe_le on public.convites_agenda
  for select to authenticated using (public.usuario_ativo());

-- ---------------------------------------------------------------------------
-- 4. QUEM VAI, e quem recebe convite
-- ---------------------------------------------------------------------------
create or replace function public.definir_pessoas_do_compromisso(
  p_compromisso uuid,
  p_pessoas     uuid[]
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_pessoas uuid[] := coalesce(p_pessoas, array[]::uuid[]);
begin
  if not public.usuario_edita() then
    raise exception 'Sem permissão para mexer na agenda.';
  end if;

  -- Quem nao esta na equipe ativa nao entra. Recusar alto, e nao ignorar
  -- calado: marcar alguem e ver o nome sumir no salvar e pior que o erro.
  if exists (
    select 1 from unnest(v_pessoas) x(id)
     where not exists (select 1 from public.perfis p where p.user_id = x.id and p.ativo)
  ) then
    raise exception 'Alguém marcado não está na equipe ativa.';
  end if;

  delete from public.compromisso_pessoas
   where compromisso_id = p_compromisso
     and perfil_id <> all (v_pessoas);

  insert into public.compromisso_pessoas (compromisso_id, perfil_id)
  select p_compromisso, x.id from unnest(v_pessoas) x(id)
  on conflict do nothing;

  -- `responsavel_id` continua valendo como "a primeira da lista", para as
  -- telas e funcoes que ainda leem o campo antigo.
  update public.compromissos
     set responsavel_id = (
           select cp.perfil_id from public.compromisso_pessoas cp
            where cp.compromisso_id = p_compromisso
            order by cp.criado_em, cp.perfil_id limit 1)
   where id = p_compromisso;
end;
$$;

revoke all on function public.definir_pessoas_do_compromisso(uuid, uuid[]) from public, anon;
grant execute on function public.definir_pessoas_do_compromisso(uuid, uuid[])
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 5. ENFILEIRAR O CONVITE
--
-- Quem recebe: cada pessoa marcada MENOS quem criou (o compromisso ja cai na
-- Agenda Google dela pela ponte, e convite do que a gente mesma marcou e
-- ruido), mais o contato do cliente se ela pediu.
--
-- O contato do cliente e o PRINCIPAL, nao o e-mail de cobranca: cobranca
-- costuma ser o contador, e contador nao precisa saber a hora da captacao.
-- ---------------------------------------------------------------------------
create or replace function public.enfileirar_convites_de_agenda(
  p_compromisso uuid,
  p_acao        text
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_c   public.compromissos;
  v_org text;
  v_n   integer := 0;
begin
  select * into v_c from public.compromissos where id = p_compromisso;
  if v_c.id is null then
    raise exception 'Compromisso não encontrado.';
  end if;

  select p.nome into v_org from public.perfis p where p.user_id = v_c.criado_por;

  -- A EQUIPE, menos quem criou.
  insert into public.convites_agenda (
    compromisso_id, acao, sequencia, titulo, quando, termina_em, dia_inteiro,
    fuso, local, observacao, organizador, destino_email, destino_nome, quem)
  select v_c.id, p_acao, v_c.versao_convite, v_c.titulo, v_c.quando, v_c.termina_em,
         v_c.dia_inteiro, v_c.fuso, v_c.local, v_c.observacao, v_org,
         btrim(p.email), p.nome, 'equipe'
    from public.compromisso_pessoas cp
    join public.perfis p on p.user_id = cp.perfil_id
   where cp.compromisso_id = v_c.id
     and p.user_id is distinct from v_c.criado_por
     and p.ativo
     and coalesce(btrim(p.email), '') <> ''
  on conflict do nothing;
  get diagnostics v_n = row_count;

  -- O CLIENTE, se ela marcou.
  if v_c.convidar_cliente and v_c.cliente_id is not null then
    insert into public.convites_agenda (
      compromisso_id, acao, sequencia, titulo, quando, termina_em, dia_inteiro,
      fuso, local, observacao, organizador, destino_email, destino_nome, quem)
    select v_c.id, p_acao, v_c.versao_convite, v_c.titulo, v_c.quando, v_c.termina_em,
           v_c.dia_inteiro, v_c.fuso, v_c.local, v_c.observacao, v_org,
           btrim(cu.email), cu.nome, 'cliente'
      from public.clientes_usuarios cu
     where cu.cliente_id = v_c.cliente_id
       and cu.ativo
       and coalesce(btrim(cu.email), '') <> ''
     order by (cu.papel_cliente = 'principal') desc, cu.criado_em
     limit 1
    on conflict do nothing;
    v_n := v_n + 1;
  end if;

  return v_n;
end;
$$;

revoke all on function public.enfileirar_convites_de_agenda(uuid, text)
  from public, anon, authenticated;
grant execute on function public.enfileirar_convites_de_agenda(uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- 6. QUEM O CLIENTE VAI RECEBER — para a tela dizer ANTES de salvar
--
-- "Vai um convite para Bruna (bruna@...)" escrito na tela é o que separa
-- convidar o cliente de convidar o cliente sem querer.
-- ---------------------------------------------------------------------------
create or replace function public.contato_de_agenda_do_cliente(p_cliente uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case when public.usuario_ve_cliente(p_cliente) then
    coalesce((
      select jsonb_build_object('nome', cu.nome, 'email', btrim(cu.email))
        from public.clientes_usuarios cu
       where cu.cliente_id = p_cliente
         and cu.ativo
         and coalesce(btrim(cu.email), '') <> ''
       order by (cu.papel_cliente = 'principal') desc, cu.criado_em
       limit 1
    ), 'null'::jsonb)
  end;
$$;

revoke all on function public.contato_de_agenda_do_cliente(uuid) from public, anon;
grant execute on function public.contato_de_agenda_do_cliente(uuid)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 7. A FILA, PARA QUEM MANDA
-- ---------------------------------------------------------------------------
create or replace function public.convites_de_agenda_para_enviar(p_limite integer default 50)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(x order by x->>'criadoEm'), '[]'::jsonb) from (
    select jsonb_build_object(
      'id',           c.id,
      'compromisso',  c.compromisso_id,
      'acao',         c.acao,
      'sequencia',    c.sequencia,
      'titulo',       c.titulo,
      'quando',       c.quando,
      'terminaEm',    c.termina_em,
      'diaInteiro',   c.dia_inteiro,
      'fuso',         c.fuso,
      'local',        c.local,
      'observacao',   c.observacao,
      'organizador',  c.organizador,
      'email',        c.destino_email,
      'nome',         c.destino_nome,
      'quem',         c.quem,
      'criadoEm',     c.criado_em) as x
      from public.convites_agenda c
     where c.status = 'na_fila'
       -- Tres tentativas separam queda de rede de e-mail errado. Depois
       -- disso alguem tem de olhar, e a tela mostra.
       and c.tentativas < 3
     order by c.criado_em
     limit greatest(1, least(coalesce(p_limite, 50), 200))
  ) y;
$$;

revoke all on function public.convites_de_agenda_para_enviar(integer)
  from public, anon, authenticated;
grant execute on function public.convites_de_agenda_para_enviar(integer) to service_role;

create or replace function public.convite_de_agenda_enviado(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.convites_agenda
     set status = 'enviado', enviado_em = now(), erro = null,
         tentativas = tentativas + 1
   where id = p_id and status <> 'enviado';
end;
$$;

create or replace function public.convite_de_agenda_falhou(p_id uuid, p_erro text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.convites_agenda
     set tentativas = tentativas + 1,
         erro = left(coalesce(p_erro, 'Falhou sem dizer por quê.'), 500),
         -- Na terceira, para de tentar e FICA VISIVEL. Fila que tenta para
         -- sempre e fila que ninguem olha.
         status = case when tentativas + 1 >= 3 then 'falhou' else 'na_fila' end
   where id = p_id;
end;
$$;

revoke all on function public.convite_de_agenda_enviado(uuid) from public, anon, authenticated;
grant execute on function public.convite_de_agenda_enviado(uuid) to service_role;
revoke all on function public.convite_de_agenda_falhou(uuid, text) from public, anon, authenticated;
grant execute on function public.convite_de_agenda_falhou(uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- 8. AS FUNCOES DA AGENDA, com quem vai em lista
--
-- As assinaturas antigas saem antes: uma funcao de N parametros e outra de
-- N+1 com default convivem, e a chamada de N vira ambigua. Licao da 0086.
-- ---------------------------------------------------------------------------
drop function if exists public.criar_compromisso(
  text, timestamptz, timestamptz, boolean, uuid, uuid, text, text, text);
drop function if exists public.editar_compromisso(
  uuid, text, timestamptz, timestamptz, boolean, uuid, uuid, text, text, text[]);

CREATE OR REPLACE FUNCTION public.criar_compromisso(p_titulo text, p_quando timestamp with time zone, p_termina_em timestamp with time zone DEFAULT NULL::timestamp with time zone, p_dia_inteiro boolean DEFAULT false, p_cliente uuid DEFAULT NULL::uuid, p_responsavel uuid DEFAULT NULL::uuid, p_local text DEFAULT NULL::text, p_observacao text DEFAULT NULL::text, p_fuso text DEFAULT 'America/Sao_Paulo'::text, p_pessoas uuid[] DEFAULT NULL::uuid[], p_convidar_cliente boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_id uuid;
begin
  if not public.usuario_edita() then
    raise exception 'Sem permissão para marcar na agenda.';
  end if;
  if p_titulo is null or length(btrim(p_titulo)) = 0 then
    raise exception 'O compromisso precisa de um título.';
  end if;
  if p_quando is null then
    raise exception 'O compromisso precisa de uma data.';
  end if;
  if p_termina_em is not null and p_termina_em <= p_quando then
    raise exception 'O fim do compromisso tem de ser depois do começo.';
  end if;
  if p_cliente is not null
     and not exists (select 1 from public.clientes where id = p_cliente) then
    raise exception 'Cliente não encontrado.';
  end if;

  insert into public.compromissos
    (titulo, quando, termina_em, dia_inteiro, fuso, cliente_id, responsavel_id,
     local, observacao, criado_por, convidar_cliente)
  values
    (btrim(p_titulo), p_quando, p_termina_em, coalesce(p_dia_inteiro, false),
     coalesce(nullif(btrim(p_fuso), ''), 'America/Sao_Paulo'),
     p_cliente, p_responsavel,
     nullif(btrim(coalesce(p_local, '')), ''),
     nullif(btrim(coalesce(p_observacao, '')), ''),
     auth.uid(),
     coalesce(p_convidar_cliente, false) and p_cliente is not null)
  returning id into v_id;

  -- QUEM VAI, em lista (0091). A chave antiga `p_responsavel` continua
  -- aceita: ela vira uma lista de um, e `definir_pessoas_do_compromisso`
  -- reescreve o `responsavel_id` com a primeira da lista.
  perform public.definir_pessoas_do_compromisso(
    v_id,
    coalesce(
      nullif(p_pessoas, array[]::uuid[]),
      case when p_responsavel is null then array[]::uuid[] else array[p_responsavel] end));

  -- E o convite sai. Para a equipe marcada menos quem criou, e para o cliente
  -- se ela pediu.
  perform public.enfileirar_convites_de_agenda(v_id, 'convite');

  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.editar_compromisso(p_compromisso uuid, p_titulo text DEFAULT NULL::text, p_quando timestamp with time zone DEFAULT NULL::timestamp with time zone, p_termina_em timestamp with time zone DEFAULT NULL::timestamp with time zone, p_dia_inteiro boolean DEFAULT NULL::boolean, p_cliente uuid DEFAULT NULL::uuid, p_responsavel uuid DEFAULT NULL::uuid, p_local text DEFAULT NULL::text, p_observacao text DEFAULT NULL::text, p_limpar text[] DEFAULT NULL::text[], p_pessoas uuid[] DEFAULT NULL::uuid[], p_convidar_cliente boolean DEFAULT NULL::boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_limpar text[] := coalesce(p_limpar, array[]::text[]);
  v_ini timestamptz;
  v_fim timestamptz;
  v_antes public.compromissos;
  v_dps   public.compromissos;
begin
  if not public.usuario_edita() then
    raise exception 'Sem permissão para mexer na agenda.';
  end if;
  if p_titulo is not null and length(btrim(p_titulo)) = 0 then
    raise exception 'O compromisso precisa de um título.';
  end if;

  -- O periodo e conferido com os valores que VAO FICAR, nao so com os que
  -- vieram: mudar so o comeco para depois do fim tem de ser recusado.
  select coalesce(p_quando, quando),
         case when 'fim' = any (v_limpar) then null
              else coalesce(p_termina_em, termina_em) end
    into v_ini, v_fim
    from public.compromissos where id = p_compromisso;
  if v_ini is null then raise exception 'Compromisso não encontrado.'; end if;
  if v_fim is not null and v_fim <= v_ini then
    raise exception 'O fim do compromisso tem de ser depois do começo.';
  end if;

  select * into v_antes from public.compromissos where id = p_compromisso;

  update public.compromissos set
    titulo         = coalesce(nullif(btrim(coalesce(p_titulo, '')), ''), titulo),
    quando         = coalesce(p_quando, quando),
    termina_em     = case when 'fim' = any (v_limpar) then null
                          else coalesce(p_termina_em, termina_em) end,
    dia_inteiro    = coalesce(p_dia_inteiro, dia_inteiro),
    cliente_id     = case when 'cliente' = any (v_limpar) then null
                          else coalesce(p_cliente, cliente_id) end,
    responsavel_id = case when 'responsavel' = any (v_limpar) then null
                          else coalesce(p_responsavel, responsavel_id) end,
    local          = case when 'local' = any (v_limpar) then null
                          else coalesce(nullif(btrim(coalesce(p_local, '')), ''), local) end,
    observacao     = case when 'observacao' = any (v_limpar) then null
                          else coalesce(nullif(btrim(coalesce(p_observacao, '')), ''), observacao) end,
    convidar_cliente = coalesce(p_convidar_cliente, convidar_cliente)
  where id = p_compromisso;

  if not found then raise exception 'Compromisso não encontrado.'; end if;

  -- Quem vai: nulo e "nao mexe", lista vazia e "tire todos".
  if p_pessoas is not null then
    perform public.definir_pessoas_do_compromisso(p_compromisso, p_pessoas);
  end if;

  select * into v_dps from public.compromissos where id = p_compromisso;

  -- O CONVITE SO SAI DE NOVO SE MUDOU O QUE IMPORTA para quem foi convidado:
  -- titulo, hora, duracao, lugar. Mudar a observacao interna nao enche a
  -- caixa de entrada de ninguem — e-mail demais ensina a ignorar e-mail.
  --
  -- E `versao_convite` SOBE: calendario so aceita atualizacao com SEQUENCE
  -- maior que a anterior. Sem isso, mudar a hora deixaria a pessoa com o
  -- horario velho e nenhum aviso.
  if v_antes.titulo is distinct from v_dps.titulo
     or v_antes.quando is distinct from v_dps.quando
     or v_antes.termina_em is distinct from v_dps.termina_em
     or v_antes.dia_inteiro is distinct from v_dps.dia_inteiro
     or v_antes.local is distinct from v_dps.local
  then
    update public.compromissos set versao_convite = versao_convite + 1
     where id = p_compromisso;
  end if;

  -- Enfileira sempre que houve mudanca que importa OU entrou gente nova. A
  -- trava de repetido e o indice unico por (compromisso, e-mail, acao,
  -- sequencia): quem ja recebeu esta versao nao recebe de novo.
  perform public.enfileirar_convites_de_agenda(p_compromisso, 'convite');
end;
$function$;

CREATE OR REPLACE FUNCTION public.apagar_compromisso(p_compromisso uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if not public.usuario_edita() then
    raise exception 'Sem permissão para mexer na agenda.';
  end if;
  -- O CANCELAMENTO SAI ANTES DO DELETE, e nao depois.
  --
  -- Depois nao ha mais de onde tirar quem ia nem o que era: `compromisso_pessoas`
  -- cai por cascade e a linha some. Quem foi convidado ficaria com o evento na
  -- agenda para sempre, e apareceria na captacao que nao existe mais.
  if exists (select 1 from public.compromissos where id = p_compromisso) then
    update public.compromissos set versao_convite = versao_convite + 1
     where id = p_compromisso;
    perform public.enfileirar_convites_de_agenda(p_compromisso, 'cancelamento');
  end if;

  delete from public.compromissos where id = p_compromisso;
  if not found then raise exception 'Compromisso não encontrado.'; end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.agenda(p_de date DEFAULT CURRENT_DATE, p_ate date DEFAULT (CURRENT_DATE + 30))
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case when not public.usuario_ativo() then null::jsonb else
    coalesce((
      select jsonb_agg(x order by x->>'quando', x->>'hora', x->>'oQue') from (

        select jsonb_build_object(
          'tipo', 'publicacao', 'id', p.id::text,
          'quando', (p.agendado_para at time zone c.fuso_horario)::date,
          'hora', to_char(p.agendado_para at time zone c.fuso_horario, 'HH24:MI'),
          'clienteNome', c.nome, 'clienteId', c.id, 'oQue', p.titulo_interno,
          'detalhe', p.tipo::text, 'editavel', false) as x
          from public.posts p join public.clientes c on c.id = p.cliente_id
         where p.agendado_para is not null
           and (p.agendado_para at time zone c.fuso_horario)::date between p_de and p_ate

        union all
        select jsonb_build_object(
          'tipo', 'captacao', 'id', s.id::text, 'quando', s.data, 'hora', null,
          'clienteNome', c.nome, 'clienteId', c.id,
          'oQue', s.titulo, 'detalhe', coalesce(s.local, ''), 'editavel', false)
          from public.sessoes_captacao s join public.clientes c on c.id = s.cliente_id
         where s.data between p_de and p_ate

        union all
        select jsonb_build_object(
          'tipo', 'marco', 'id', m.id::text, 'quando', m.prazo, 'hora', null,
          'clienteNome', c.nome, 'clienteId', c.id,
          'oQue', m.titulo, 'detalhe', sv.nome, 'editavel', false)
          from public.marcos m
          join public.cliente_servicos cs on cs.id = m.cliente_servico_id
          join public.servicos sv on sv.id = cs.servico_id
          join public.clientes c on c.id = cs.cliente_id
         where m.prazo between p_de and p_ate and m.concluido_em is null

        union all
        select jsonb_build_object(
          'tipo', 'cobranca', 'id', v.id::text, 'quando', v.vencimento, 'hora', null,
          'clienteNome', c.nome, 'clienteId', c.id,
          'oQue', v.descricao, 'detalhe', v.situacao, 'editavel', false)
          from public.lancamentos_com_situacao v
          join public.clientes c on c.id = v.cliente_id
         where v.vencimento between p_de and p_ate and v.natureza = 'receita'
           and v.situacao in ('previsto', 'atrasado')

        union all
        -- O UNICO QUE A AGENDA CRIA, e o unico editavel daqui.
        select jsonb_build_object(
          'tipo', 'compromisso', 'id', k.id::text,
          'quando', (k.quando at time zone k.fuso)::date,
          'hora', case when k.dia_inteiro then null
                       else to_char(k.quando at time zone k.fuso, 'HH24:MI') end,
          'clienteNome', cc.nome, 'clienteId', cc.id,
          'oQue', k.titulo,
          -- O detalhe mostra o lugar; sem lugar, QUEM VAI — e agora pode ser
          -- mais de uma pessoa (0091).
          'detalhe', coalesce(
            nullif(k.local, ''),
            (select string_agg(p2.nome, ', ' order by p2.nome)
               from public.compromisso_pessoas cp2
               join public.perfis p2 on p2.user_id = cp2.perfil_id
              where cp2.compromisso_id = k.id),
            ''),
          'pessoasIds', coalesce((
            select jsonb_agg(cp3.perfil_id)
              from public.compromisso_pessoas cp3
             where cp3.compromisso_id = k.id), '[]'::jsonb),
          'convidarCliente', k.convidar_cliente,
          'editavel', public.usuario_edita())
          from public.compromissos k
          left join public.clientes cc on cc.id = k.cliente_id
          left join public.perfis    pf on pf.user_id = k.responsavel_id
         where not public.usuario_cliente()
           and (k.quando at time zone k.fuso)::date between p_de and p_ate
      ) y), '[]'::jsonb)
  end;
$function$;

revoke all on function public.criar_compromisso(
  text, timestamptz, timestamptz, boolean, uuid, uuid, text, text, text, uuid[], boolean)
  from public, anon;
grant execute on function public.criar_compromisso(
  text, timestamptz, timestamptz, boolean, uuid, uuid, text, text, text, uuid[], boolean)
  to authenticated, service_role;

revoke all on function public.editar_compromisso(
  uuid, text, timestamptz, timestamptz, boolean, uuid, uuid, text, text, text[], uuid[], boolean)
  from public, anon;
grant execute on function public.editar_compromisso(
  uuid, text, timestamptz, timestamptz, boolean, uuid, uuid, text, text, text[], uuid[], boolean)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 9. O CRON QUE ESVAZIA A FILA
--
-- Mesmo desenho de `agendar_ponte_google` (0080), inclusive a lição dela: a
-- trava NAO exige papel quando nao ha `auth.uid()`, porque o unico caminho
-- documentado para chamar isto e o SQL editor do Supabase, onde nao ha
-- usuario logado — e exigir papel ali seria trancar a porta por onde se entra.
-- ---------------------------------------------------------------------------
create or replace function public.agendar_convites_de_agenda()
returns text
language plpgsql
security definer
set search_path = public, pg_temp, cron
as $$
declare v_falta text;
begin
  if auth.uid() is not null and not public.usuario_admin() then
    raise exception 'Só a direção agenda o envio de convites.';
  end if;

  select string_agg(c.nome, ', ') into v_falta
    from (values ('convite_agenda_url'), ('tick_secret')) as c(nome)
   where not exists (select 1 from vault.decrypted_secrets v where v.name = c.nome);

  if v_falta is not null then
    return format(
      'Falta %s no Vault. Cadastre e rode select public.agendar_convites_de_agenda() de novo.',
      v_falta);
  end if;

  if exists (select 1 from cron.job where jobname = 'convite-agenda') then
    perform cron.unschedule('convite-agenda');
  end if;

  -- De cinco em cinco minutos. Convite nao e urgente a ponto de justificar um
  -- minuto, e e urgente demais para esperar uma hora: quem marcou acabou de
  -- avisar a pessoa pelo WhatsApp e quer que o e-mail ja tenha chegado.
  perform cron.schedule(
    'convite-agenda',
    '*/5 * * * *',
    $cron$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets
               where name = 'convite_agenda_url'),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-tick-secret', (select decrypted_secret from vault.decrypted_secrets
                           where name = 'tick_secret')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 55000
    );
    $cron$
  );

  return 'Agendado: os convites da agenda saem a cada cinco minutos.';
end;
$$;

revoke all on function public.agendar_convites_de_agenda() from public, anon;
grant execute on function public.agendar_convites_de_agenda() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 10. O LEITOR QUE A TELA DE EDITAR USA
--
-- Sem `pessoasIds` aqui o formulário de corrigir abriria com "quem vai" em
-- branco e salvaria por cima, apagando a lista. É a mesma falta que a 0075
-- corrigiu em `ficha_cliente` quando a tela de editar contrato nasceu.
-- ---------------------------------------------------------------------------
create or replace function public.compromisso(p_compromisso uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case when not public.usuario_ativo() or public.usuario_cliente() then null::jsonb
    else (
      select jsonb_build_object(
        'id', k.id::text,
        'titulo', k.titulo,
        'dia', to_char(k.quando at time zone k.fuso, 'YYYY-MM-DD'),
        'hora', case when k.dia_inteiro then null
                     else to_char(k.quando at time zone k.fuso, 'HH24:MI') end,
        'horaFim', case when k.dia_inteiro or k.termina_em is null then null
                        else to_char(k.termina_em at time zone k.fuso, 'HH24:MI') end,
        'diaInteiro', k.dia_inteiro,
        'fuso', k.fuso,
        'clienteId', k.cliente_id,
        'responsavelId', k.responsavel_id,
        'pessoasIds', coalesce((
          select jsonb_agg(cp.perfil_id order by cp.criado_em, cp.perfil_id)
            from public.compromisso_pessoas cp
           where cp.compromisso_id = k.id), '[]'::jsonb),
        'convidarCliente', k.convidar_cliente,
        'local', k.local,
        'observacao', k.observacao,
        'origem', k.origem,
        'noGoogle', k.google_event_id is not null)
        from public.compromissos k where k.id = p_compromisso)
  end;
$$;
