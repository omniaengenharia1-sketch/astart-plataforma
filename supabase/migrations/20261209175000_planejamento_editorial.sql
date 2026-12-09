-- Planejamento interno: independente das peças de aprovação e da fila da Meta.
create table public.cartoes_editoriais (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  origem text not null default gen_random_uuid()::text check (char_length(origem) between 1 and 120),
  titulo text not null check (char_length(btrim(titulo)) between 1 and 240),
  data_prevista date,
  formato text not null check (formato in ('Estático','Carrossel','Reel','Story','Outro')),
  etapa text not null default 'rascunho' check (etapa in ('rascunho','producao','revisao','aprovado','pausado')),
  copy text not null default '' check (char_length(copy) <= 18000),
  legenda text not null default '' check (char_length(legenda) <= 12000),
  notas text not null default '' check (char_length(notas) <= 10000),
  criado_em timestamptz not null default now(),
  unique (cliente_id, origem)
);
create index cartoes_editoriais_data on public.cartoes_editoriais (cliente_id, data_prevista);
alter table public.cartoes_editoriais enable row level security;
revoke all on table public.cartoes_editoriais from public, anon, authenticated;
grant select, insert on public.cartoes_editoriais to authenticated;
grant update (titulo, data_prevista, formato, etapa, copy, legenda, notas) on public.cartoes_editoriais to authenticated;
create policy editorial_equipe_le on public.cartoes_editoriais for select to authenticated
  using ((select public.usuario_edita()));
create policy editorial_equipe_cria on public.cartoes_editoriais for insert to authenticated
  with check ((select public.usuario_edita()));
create policy editorial_equipe_altera on public.cartoes_editoriais for update to authenticated
  using ((select public.usuario_edita())) with check ((select public.usuario_edita()));
