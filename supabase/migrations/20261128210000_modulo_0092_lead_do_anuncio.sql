-- =============================================================================
-- 0092 — o lead do anúncio cai sozinho no comercial (Google Ads)
--
-- A dona: "eu queria conectar o CRM do sistema nas campanhas do Meta e do
-- Google [...] aí chega um lead pra mim, daí ele vai direto pro sistema, o
-- sistema registra esse lead".
--
-- São três portas diferentes, e esta é a PRIMEIRA porque não depende de
-- aprovação de ninguém: o formulário de anúncio do Google manda o lead para
-- um endereço nosso, com uma chave. Meta (formulário instantâneo) e WhatsApp
-- dependem de App Review, e foi decisão dela começar por aqui.
--
-- O QUE A DOCUMENTAÇÃO DO GOOGLE DIZ, e que desenha esta migration
--
--   · "A single lead is not guaranteed to be delivered exactly once" — eles
--     mesmos mandam deduplicar por `lead_id`. Daí o índice único em
--     `leads_recebidos (origem, externo_id)`;
--   · a resposta importa: 200 é sucesso e NÃO é reenviado; 4XX também não é
--     reenviado; só 5XX é. Então 5XX só pode sair quando o erro for NOSSO —
--     dar 4XX para um lead que a gente não soube processar é jogar o lead
--     fora para sempre;
--   · `is_test` vem `true` no envio de teste. Mas a documentação NÃO garante
--     que o botão "enviar dados de teste" preenche o campo, então o teste
--     pode chegar como lead de verdade. É por isso que a caixa de entrada
--     guarda tudo: se um "Test Lead" aparecer no funil, ela apaga, e o
--     registro de que chegou continua aqui.
--
-- POR QUE UMA CAIXA DE ENTRADA, e não só criar o lead
--
-- `leads_recebidos` guarda a CARGA CRUA de tudo que chega, antes de virar
-- lead. Se o nosso código não souber ler um campo novo, o lead não se perde:
-- fica aqui, com o erro escrito, e dá para recuperar à mão. Lead perdido é
-- dinheiro perdido, e um lead que sumiu não reclama.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. DE ONDE O LEAD VEIO — o que faz a campanha valer a pena medir
--
-- Hoje o lead tem `origem` e `canal` em texto livre. Isso responde "veio do
-- Google", e não responde "QUAL anúncio me trouxe cliente que fechou", que é
-- a única pergunta que decide onde pôr dinheiro no mês seguinte.
-- ---------------------------------------------------------------------------
alter table public.leads add column if not exists anuncio_origem text
  check (anuncio_origem is null or anuncio_origem in ('google', 'meta'));
alter table public.leads add column if not exists campanha_id text;
alter table public.leads add column if not exists formulario_id text;
alter table public.leads add column if not exists anuncio_id text;
-- O `gclid`: é por ele que se fecha o círculo com o Google depois, quando a
-- venda acontecer. Guardar agora custa uma coluna; não guardar custa a
-- medição inteira, e não dá para guardar retroativamente.
alter table public.leads add column if not exists clique_id text;

comment on column public.leads.clique_id is
  'O gclid do Google. Guardado para, no dia em que o lead virar cliente, dar '
  'para dizer ao Google qual clique deu venda.';

-- Coluna nova nasce sem grant quando a tabela tem grant por COLUNA em vez de
-- por tabela. `leads` hoje tem grant de tabela, mas a lição da 0090 custou
-- quatro testes vermelhos: `apelido` nasceu sem `select` e derrubou a ficha
-- do cliente inteira. Este bloco é o cinto de segurança — se um dia alguém
-- fechar `leads` por coluna, as colunas daqui acompanham.
do $$
declare v_col text;
begin
  if not has_table_privilege('authenticated', 'public.leads', 'select') then
    foreach v_col in array array[
      'anuncio_origem', 'campanha_id', 'formulario_id', 'anuncio_id', 'clique_id']
    loop
      execute format(
        'grant select (%I), insert (%I), update (%I) on public.leads to authenticated',
        v_col, v_col, v_col);
    end loop;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 2. A CAIXA DE ENTRADA
-- ---------------------------------------------------------------------------
create table if not exists public.leads_recebidos (
  id          uuid primary key default gen_random_uuid(),
  origem      text not null check (origem in ('google', 'meta')),
  -- O id que o provedor deu ao lead. É a chave da idempotência.
  externo_id  text not null check (length(btrim(externo_id)) > 0),
  carga       jsonb not null,
  teste       boolean not null default false,
  -- `set null` e não `cascade`: se ela apagar o lead de teste do funil, o
  -- registro de que o Google mandou algo naquela hora tem de continuar aqui.
  lead_id     uuid references public.leads(id) on delete set null,
  erro        text,
  criado_em   timestamptz not null default now()
);

create unique index if not exists leads_recebidos_uma_vez
  on public.leads_recebidos (origem, externo_id);

create index if not exists leads_recebidos_recentes_idx
  on public.leads_recebidos (criado_em desc);

-- O CRM é interno e a regra dele é `usuario_ativo()` (0025): a equipe toda lê
-- o funil. A caixa de entrada segue a MESMA regra, porque o que ela guarda é
-- nome e telefone de lead, não dinheiro. Quem escreve é só a função abaixo,
-- pelo service role — a equipe não edita o que o Google mandou.
alter table public.leads_recebidos enable row level security;
revoke all on public.leads_recebidos from anon;

drop policy if exists leads_recebidos_equipe_le on public.leads_recebidos;
create policy leads_recebidos_equipe_le on public.leads_recebidos
  for select to authenticated
  using (public.usuario_ativo());

comment on table public.leads_recebidos is
  'A carga crua de cada lead que chega de anuncio, antes de virar lead. '
  'Guarda tudo: se o codigo nao souber ler um campo, o lead nao se perde.';

-- ---------------------------------------------------------------------------
-- 3. REGISTRAR O LEAD QUE CHEGOU
--
-- Idempotente pelo par (origem, externo_id): o Google avisa que pode entregar
-- o mesmo lead duas vezes, e lead em duplicata no funil é a pessoa recebendo
-- duas mensagens de boas-vindas.
-- ---------------------------------------------------------------------------
create or replace function public.registrar_lead_de_anuncio(
  p_origem     text,
  p_externo_id text,
  p_carga      jsonb,
  p_nome       text default null,
  p_whatsapp   text default null,
  p_email      text default null,
  p_empresa    text default null,
  p_campanha   text default null,
  p_formulario text default null,
  p_anuncio    text default null,
  p_clique     text default null,
  p_teste      boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_recebido uuid;
  v_lead     uuid;
  v_erro     text;
  v_nome     text := nullif(btrim(coalesce(p_nome, '')), '');
  v_fone     text := nullif(regexp_replace(coalesce(p_whatsapp, ''), '[^0-9]', '', 'g'), '');
  v_email    text := nullif(btrim(coalesce(p_email, '')), '');
begin
  if p_origem is null or p_origem not in ('google', 'meta') then
    raise exception 'Origem de anúncio desconhecida: "%".', p_origem;
  end if;
  if length(btrim(coalesce(p_externo_id, ''))) = 0 then
    raise exception 'O lead veio sem id do provedor: sem ele não há como evitar duplicata.';
  end if;

  -- A CAIXA DE ENTRADA PRIMEIRO, sempre. Mesmo que tudo depois dê errado, a
  -- carga fica guardada e o lead é recuperável à mão.
  insert into public.leads_recebidos (origem, externo_id, carga, teste)
  values (p_origem, btrim(p_externo_id), coalesce(p_carga, '{}'::jsonb), coalesce(p_teste, false))
  on conflict (origem, externo_id) do nothing
  returning id into v_recebido;

  -- Já tínhamos visto este lead. Devolve o que existe e não cria nada: é
  -- isto que faz o reenvio do Google virar no-op.
  if v_recebido is null then
    select r.id, r.lead_id into v_recebido, v_lead
      from public.leads_recebidos r
     where r.origem = p_origem and r.externo_id = btrim(p_externo_id);
    return jsonb_build_object('recebido', v_recebido, 'lead', v_lead, 'novo', false);
  end if;

  -- LEAD DE TESTE NÃO ENTRA NO FUNIL. O botão "enviar dados de teste" do
  -- Google manda nome e e-mail de mentira; virar cartão no comercial seria
  -- sujeira que alguém tem de limpar na mão.
  if coalesce(p_teste, false) then
    return jsonb_build_object(
      'recebido', v_recebido, 'lead', null, 'novo', true, 'teste', true);
  end if;

  -- O `begin/exception` aqui não é enfeite: ele existe para que uma falha ao
  -- criar o LEAD não leve embora o registro do que CHEGOU. Sem ele a
  -- transação inteira volta atrás e a promessa do parágrafo acima é mentira.
  begin
    -- `etapa` fica de FORA de propósito: o default da coluna é a primeira
    -- etapa do funil, e ela já mudou uma vez (a 0025 tinha treze etapas, hoje
    -- são seis). Repetir o nome aqui seria uma segunda fonte para a mesma
    -- verdade, e a que erra é sempre a que ninguém lembra de mudar.
    insert into public.leads (
      nome, empresa, whatsapp, origem, canal,
      anuncio_origem, campanha_id, formulario_id, anuncio_id, clique_id,
      notas)
    values (
      coalesce(v_nome, 'Lead sem nome'),
      nullif(btrim(coalesce(p_empresa, '')), ''),
      v_fone,
      case p_origem when 'google' then 'Google Ads' else 'Meta Ads' end,
      'anuncio',
      p_origem,
      nullif(btrim(coalesce(p_campanha, '')), ''),
      nullif(btrim(coalesce(p_formulario, '')), ''),
      nullif(btrim(coalesce(p_anuncio, '')), ''),
      nullif(btrim(coalesce(p_clique, '')), ''),
      -- O e-mail entra nas notas porque `leads` não tem coluna de e-mail, e
      -- criar uma mexeria no meio do comercial sem ela ter pedido. Jogar o
      -- e-mail fora, não: é com ele que se responde quem veio do formulário.
      case when v_email is null then null else 'E-mail: ' || v_email end)
    returning id into v_lead;
  exception when others then
    -- Falha silenciosa é proibida: o motivo fica escrito na linha e aparece
    -- na tela de "o que chegou".
    v_erro := sqlerrm;
    v_lead := null;
  end;

  update public.leads_recebidos
     set lead_id = v_lead, erro = v_erro
   where id = v_recebido;

  return jsonb_build_object(
    'recebido', v_recebido, 'lead', v_lead, 'novo', true, 'erro', v_erro);
end;
$$;

revoke all on function public.registrar_lead_de_anuncio(
  text, text, jsonb, text, text, text, text, text, text, text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.registrar_lead_de_anuncio(
  text, text, jsonb, text, text, text, text, text, text, text, text, boolean)
  to service_role;

-- ---------------------------------------------------------------------------
-- 4. A CHAVE DO WEBHOOK, no cofre
--
-- Mesmo desenho do `token_do_webhook_asaas` (0083): o PostgREST não expõe o
-- schema `vault`, e expor seria abrir a porta dos segredos. Quem lê é uma
-- função `security definer`, liberada só para o service role.
--
-- A chave em si nunca passa por aqui: ela é cadastrada uma vez com
--   select vault.create_secret('<chave>', 'lead_google_key');
-- e o mesmo texto vai no campo "chave" do formulário, no painel do Google.
-- ---------------------------------------------------------------------------
create or replace function public.chave_do_lead_google()
returns text
language sql
stable
security definer
set search_path = public, vault, pg_temp
as $$
  select nullif(btrim(v.decrypted_secret), '')
    from vault.decrypted_secrets v
   where v.name = 'lead_google_key'
   limit 1;
$$;

revoke all on function public.chave_do_lead_google() from public, anon, authenticated;
grant execute on function public.chave_do_lead_google() to service_role;

-- ---------------------------------------------------------------------------
-- 5. O QUE A TELA DO COMERCIAL MOSTRA
--
-- Serve para duas perguntas: "chegou algum lead do anúncio hoje?" e, quando
-- ela jurar que o Google mandou e não apareceu no funil, "chegou e deu erro,
-- ou não chegou?". Sem esta lista a resposta seria "não sei".
-- ---------------------------------------------------------------------------
create or replace function public.leads_recebidos_recentes(p_limite integer default 20)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case when public.usuario_ativo() then
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',       r.id,
        'origem',   r.origem,
        'teste',    r.teste,
        'quando',   r.criado_em,
        'erro',     r.erro,
        'leadId',   r.lead_id,
        'leadNome', l.nome)
        order by r.criado_em desc)
      from (select * from public.leads_recebidos
             order by criado_em desc
             limit greatest(1, least(coalesce(p_limite, 20), 100))) r
      left join public.leads l on l.id = r.lead_id
    ), '[]'::jsonb)
  end;
$$;

revoke all on function public.leads_recebidos_recentes(integer) from public, anon;
grant execute on function public.leads_recebidos_recentes(integer)
  to authenticated, service_role;
