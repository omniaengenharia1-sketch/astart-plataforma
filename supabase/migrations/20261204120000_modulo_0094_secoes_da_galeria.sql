-- =============================================================================
-- 0094 — a galeria se divide em seções
--
-- A dona: "quando eu for enviar um álbum, que eu possa separar em galerias.
-- Vou entregar um aniversário agora que tirei foto da decoração e do buffet,
-- queria poder separar: festa, buffet, decoração. No Pixieset dá."
--
-- No Pixieset isso se chama "set": uma coleção tem vários conjuntos, e o
-- cliente navega por eles. Aqui a galeria continua sendo UMA entrega, com um
-- link só, e ganha SEÇÕES dentro. Cada foto está em uma seção ou em nenhuma.
--
-- POR QUE SEÇÃO DENTRO DA GALERIA, E NÃO TRÊS GALERIAS
--
-- Três galerias dariam três links para a cliente, três capas, três "baixar
-- tudo" e três linhas na ficha para a MESMA festa. O que ela quer é a festa
-- inteira numa entrega, organizada. Então: uma galeria, um link, e dentro dele
-- "Festa", "Buffet", "Decoração".
--
-- O QUE O BANCO GARANTE, e não só o código
--
--   · uma foto não entra numa seção de OUTRA galeria. É uma chave estrangeira
--     composta (galeria_id, secao_id) → galeria_secoes (galeria_id, id). Se a
--     tela errar, o banco recusa — a função confere antes só para dar um
--     recado em português em vez do erro da chave;
--   · apagar uma seção NUNCA apaga foto: `on delete set null (secao_id)`.
--     As fotos voltam para "sem seção" e continuam na galeria. A dona pediu
--     separar, não um atalho novo para perder foto;
--   · duas seções com o mesmo nome na mesma galeria não existem, nem
--     "Buffet" e "buffet": índice único por nome normalizado.
--
-- Nome e ordem são os únicos dados de uma seção. Sem capa própria, sem senha,
-- sem recado: isso é da galeria. Quando a prática pedir mais, a tabela está
-- aqui para crescer.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- A tabela
-- ---------------------------------------------------------------------------
create table if not exists public.galeria_secoes (
  id         uuid primary key default gen_random_uuid(),
  galeria_id uuid not null references public.galerias(id) on delete cascade,
  nome       text not null check (length(btrim(nome)) between 1 and 60),
  ordem      integer not null default 0,
  criado_em  timestamptz not null default now(),
  -- Alvo da chave composta dos itens: (galeria, seção) é um par que existe.
  constraint galeria_secoes_galeria_e_id unique (galeria_id, id)
);

comment on table public.galeria_secoes is
  'Os "conjuntos" de uma galeria (Festa, Buffet, Decoracao). Um item esta em '
  'uma secao ou em nenhuma; apagar a secao solta as fotos, nao as apaga.';

create index if not exists galeria_secoes_galeria_idx
  on public.galeria_secoes (galeria_id, ordem);

-- "Buffet" e "buffet" são a mesma seção. Comparar pelo nome normalizado.
create unique index if not exists galeria_secoes_nome_unico
  on public.galeria_secoes (galeria_id, lower(btrim(nome)));

-- ---------------------------------------------------------------------------
-- A coluna no item, presa à galeria dele
-- ---------------------------------------------------------------------------
alter table public.galeria_itens add column if not exists secao_id uuid;

-- A chave composta é o que impede uma foto de ir para a seção de outra
-- galeria. `on delete set null (secao_id)`: só a seção zera; `galeria_id` é
-- not null e fica (Postgres 15+ aceita nomear as colunas que zeram).
alter table public.galeria_itens drop constraint if exists galeria_itens_secao_da_mesma_galeria;
alter table public.galeria_itens
  add constraint galeria_itens_secao_da_mesma_galeria
  foreign key (galeria_id, secao_id)
  references public.galeria_secoes (galeria_id, id)
  on delete set null (secao_id);

create index if not exists galeria_itens_secao_idx
  on public.galeria_itens (secao_id);

-- ---------------------------------------------------------------------------
-- RLS — quem vê a galeria vê as seções; quem edita, mexe
-- ---------------------------------------------------------------------------
alter table public.galeria_secoes enable row level security;
revoke all on public.galeria_secoes from anon;

-- `usuario_ve_galeria` já responde pelos dois lados: equipe ativa, ou cliente
-- daquela galeria com o módulo ligado. Mesma porta do bucket (0035).
drop policy if exists galeria_secoes_le on public.galeria_secoes;
create policy galeria_secoes_le on public.galeria_secoes
  for select to authenticated
  using (public.usuario_ve_galeria(galeria_id));

drop policy if exists galeria_secoes_escreve on public.galeria_secoes;
create policy galeria_secoes_escreve on public.galeria_secoes
  for all to authenticated
  using (public.usuario_edita()) with check (public.usuario_edita());

-- ---------------------------------------------------------------------------
-- criar_secao_galeria — "Festa", e pronto
-- ---------------------------------------------------------------------------
create or replace function public.criar_secao_galeria(p_galeria uuid, p_nome text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_nome  text := btrim(coalesce(p_nome, ''));
  v_ordem integer;
  v_id    uuid;
begin
  if not public.usuario_edita() then
    raise exception 'Seu acesso não cria seção na galeria.';
  end if;
  if not exists (select 1 from public.galerias where id = p_galeria) then
    raise exception 'Galeria não encontrada.';
  end if;
  if length(v_nome) = 0 then
    raise exception 'Dê um nome à seção. Ex.: Festa, Buffet, Decoração.';
  end if;
  if length(v_nome) > 60 then
    raise exception 'O nome da seção é longo demais: até 60 letras.';
  end if;
  if exists (select 1 from public.galeria_secoes
              where galeria_id = p_galeria and lower(btrim(nome)) = lower(v_nome)) then
    raise exception 'Já existe uma seção "%" nesta galeria.', v_nome;
  end if;

  select coalesce(max(ordem), 0) + 1 into v_ordem
    from public.galeria_secoes where galeria_id = p_galeria;

  insert into public.galeria_secoes (galeria_id, nome, ordem)
  values (p_galeria, v_nome, v_ordem)
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'nome', v_nome, 'ordem', v_ordem);
end;
$$;

-- ---------------------------------------------------------------------------
-- remover_secao_galeria — a seção sai, as fotos FICAM
-- ---------------------------------------------------------------------------
create or replace function public.remover_secao_galeria(p_secao uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_nome   text;
  v_soltos integer;
begin
  if not public.usuario_edita() then
    raise exception 'Seu acesso não tira seção da galeria.';
  end if;

  select nome into v_nome from public.galeria_secoes where id = p_secao;
  if v_nome is null then
    raise exception 'Esta seção não existe mais. Recarregue a galeria.';
  end if;

  select count(*) into v_soltos from public.galeria_itens where secao_id = p_secao;

  -- O `delete` zera `secao_id` nos itens pela chave estrangeira. Nenhuma foto
  -- sai daqui; é a promessa que o teste sabota para conferir.
  delete from public.galeria_secoes where id = p_secao;

  return jsonb_build_object('nome', v_nome, 'itensSoltos', v_soltos);
end;
$$;

-- ---------------------------------------------------------------------------
-- mover_itens_para_secao — várias fotos de uma vez, ou para "sem seção"
-- ---------------------------------------------------------------------------
create or replace function public.mover_itens_para_secao(p_itens uuid[], p_secao uuid)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_galeria_secao uuid;
  v_fora          integer;
  v_movidos       integer;
begin
  if not public.usuario_edita() then
    raise exception 'Seu acesso não move foto entre seções.';
  end if;
  if p_itens is null or cardinality(p_itens) = 0 then
    raise exception 'Escolha pelo menos uma foto para mover.';
  end if;

  if p_secao is not null then
    select galeria_id into v_galeria_secao from public.galeria_secoes where id = p_secao;
    if v_galeria_secao is null then
      raise exception 'Esta seção não existe mais. Recarregue a galeria.';
    end if;
    -- Foto de OUTRA galeria não entra. A chave estrangeira recusaria do
    -- mesmo jeito; aqui é só para o recado ser legível.
    select count(*) into v_fora
      from public.galeria_itens i
     where i.id = any(p_itens) and i.galeria_id is distinct from v_galeria_secao;
    if v_fora > 0 then
      raise exception 'Essas fotos são de outra galeria. Uma seção só recebe fotos da própria galeria.';
    end if;
  end if;

  update public.galeria_itens
     set secao_id = p_secao
   where id = any(p_itens);
  get diagnostics v_movidos = row_count;

  return v_movidos;
end;
$$;

-- ---------------------------------------------------------------------------
-- registrar_item_galeria — a foto já nasce na seção escolhida
--
-- Mesmo corpo da 0034, mais `p_secao`. A assinatura muda, então a antiga sai
-- antes; quem chama por nome de parâmetro (a tela) não sente, e o novo tem
-- default — chamadas sem seção continuam valendo.
-- ---------------------------------------------------------------------------
drop function if exists public.registrar_item_galeria(
  uuid, text, public.tipo_midia_captacao, text, text, bigint, text, text, integer, integer, numeric);

create or replace function public.registrar_item_galeria(
  p_galeria   uuid,
  p_nome      text,
  p_tipo      public.tipo_midia_captacao,
  p_caminho   text,
  p_mime      text,
  p_bytes     bigint,
  p_miniatura text default null,
  p_poster    text default null,
  p_largura   integer default null,
  p_altura    integer default null,
  p_duracao   numeric default null,
  p_secao     uuid default null
)
returns uuid
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_id    uuid;
  v_ordem integer;
begin
  if length(btrim(coalesce(p_caminho, ''))) = 0 then
    raise exception 'O item precisa do caminho do arquivo.';
  end if;

  if p_secao is not null and not exists (
    select 1 from public.galeria_secoes where id = p_secao and galeria_id = p_galeria) then
    raise exception 'Esta seção não é desta galeria. Recarregue e escolha de novo.';
  end if;

  select coalesce(max(ordem), 0) + 1 into v_ordem
    from public.galeria_itens where galeria_id = p_galeria;

  insert into public.galeria_itens (
    galeria_id, tipo, nome, caminho, tipo_mime, tamanho_bytes,
    miniatura_caminho, poster_caminho, largura, altura, duracao_s,
    ordem, enviado_por, pronto, secao_id)
  values (
    p_galeria, p_tipo, p_nome, p_caminho, p_mime, p_bytes,
    p_miniatura, p_poster, p_largura, p_altura, p_duracao,
    v_ordem, auth.uid(), true, p_secao)
  returning id into v_id;

  -- A primeira foto vira capa sozinha. Trocar depois e um update.
  update public.galerias
     set capa_item_id = v_id
   where id = p_galeria and capa_item_id is null and p_tipo = 'foto';

  -- A contagem da sessao passa a sair dos arquivos, nao da mao.
  update public.sessoes_captacao s
     set qtd_fotos = (select count(*) from public.galeria_itens i
                        join public.galerias g on g.id = i.galeria_id
                       where g.sessao_id = s.id and i.tipo = 'foto' and i.pronto),
         qtd_videos = (select count(*) from public.galeria_itens i
                        join public.galerias g on g.id = i.galeria_id
                       where g.sessao_id = s.id and i.tipo = 'video' and i.pronto)
   where s.id = (select sessao_id from public.galerias where id = p_galeria);

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- galeria_por_token — o link passa a trazer as seções e a seção de cada item
--
-- Corpo da 0061, mais dois campos. A página do cliente agrupa por `secaoId`
-- na ordem de `secoes`; item sem seção fica depois das seções.
-- ---------------------------------------------------------------------------
create or replace function public.galeria_por_token(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_link    public.links_galeria;
  v_galeria public.galerias;
  v_hash    text;
begin
  if length(coalesce(p_token, '')) < 16 then
    return null;
  end if;
  v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');

  select * into v_link from public.links_galeria where token_hash = v_hash;
  if v_link.id is null or v_link.revogado_em is not null then
    return null;
  end if;

  select * into v_galeria from public.galerias where id = v_link.galeria_id;
  if v_galeria.arquivada_em is not null then
    return null;
  end if;

  update public.links_galeria
     set acessos = acessos + 1, ultimo_acesso_em = now()
   where id = v_link.id;

  return jsonb_build_object(
    'galeriaId', v_galeria.id,
    'titulo', coalesce(v_galeria.titulo, 'Galeria'),
    'recado', v_galeria.recado,
    'permiteDownload', v_galeria.permite_download,
    -- CAMINHO, não URL. Quem assina é a Edge Function, com validade curta.
    'capa', (select i.caminho
               from public.galeria_itens i
              where i.id = v_galeria.capa_item_id
                and i.galeria_id = v_galeria.id
                and i.pronto),
    'capaItemId', v_galeria.capa_item_id,
    'cliente', (select c.nome from public.clientes c
                  join public.sessoes_captacao s on s.cliente_id = c.id
                 where s.id = v_galeria.sessao_id),
    'quando', (select s.data from public.sessoes_captacao s where s.id = v_galeria.sessao_id),
    'secoes', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'nome', s.nome, 'ordem', s.ordem)
                       order by s.ordem, s.criado_em)
        from public.galeria_secoes s
       where s.galeria_id = v_galeria.id), '[]'::jsonb),
    'itens', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id,
        'tipo', i.tipo,
        'nome', i.nome,
        'caminho', i.caminho,
        'miniatura', i.miniatura_caminho,
        'poster', i.poster_caminho,
        'largura', i.largura,
        'altura', i.altura,
        'duracao', i.duracao_s,
        'bytes', i.tamanho_bytes,
        'secaoId', i.secao_id)
        order by i.ordem)
      from public.galeria_itens i
     where i.galeria_id = v_galeria.id and i.pronto), '[]'::jsonb),
    'favoritos', coalesce((
      select jsonb_agg(f.item_id) from public.galeria_favoritos f
       where f.galeria_id = v_galeria.id), '[]'::jsonb)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Portas
-- ---------------------------------------------------------------------------
revoke all on function public.criar_secao_galeria(uuid, text) from public, anon;
revoke all on function public.remover_secao_galeria(uuid) from public, anon;
revoke all on function public.mover_itens_para_secao(uuid[], uuid) from public, anon;
revoke all on function public.registrar_item_galeria(
  uuid, text, public.tipo_midia_captacao, text, text, bigint, text, text, integer, integer, numeric, uuid)
  from public, anon;
revoke all on function public.galeria_por_token(text) from public, anon, authenticated;

grant execute on function public.criar_secao_galeria(uuid, text) to authenticated, service_role;
grant execute on function public.remover_secao_galeria(uuid) to authenticated, service_role;
grant execute on function public.mover_itens_para_secao(uuid[], uuid) to authenticated, service_role;
grant execute on function public.registrar_item_galeria(
  uuid, text, public.tipo_midia_captacao, text, text, bigint, text, text, integer, integer, numeric, uuid)
  to authenticated;
grant execute on function public.galeria_por_token(text) to service_role;

comment on function public.criar_secao_galeria(uuid, text) is
  'Cria uma secao ("Festa") numa galeria. Nome unico por galeria, sem distinguir maiusculas.';
comment on function public.remover_secao_galeria(uuid) is
  'Apaga a secao e SOLTA as fotos dela (voltam para "sem secao"). Nunca apaga foto.';
comment on function public.mover_itens_para_secao(uuid[], uuid) is
  'Move fotos para uma secao da mesma galeria, ou para nenhuma (null). Devolve quantas moveu.';
