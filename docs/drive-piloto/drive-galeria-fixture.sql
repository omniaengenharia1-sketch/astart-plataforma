-- Minimal schema fixture. NEVER run this in an existing database.
create role anon;
create role authenticated;
create role service_role;
create schema auth;
-- Stand-in digest for testing lookup logic, not cryptography: fixture only.
create schema extensions;
create function extensions.digest(text,text) returns bytea language sql immutable as $$ select convert_to($1,'UTF8') $$;
create table auth.sessions(id uuid primary key, user_id uuid not null, not_after timestamptz);
create table public.perfis(user_id uuid primary key, papel text not null, ativo boolean not null);
create table public.clientes_usuarios(user_id uuid, cliente_id uuid, ativo boolean not null);
create function public.cliente_tem_modulo(uuid,text) returns boolean language sql stable
as $$ select $1 = '00000000-0000-0000-0000-000000000301'::uuid and $2 = 'galeria' $$;
create type public.tipo_midia_captacao as enum ('foto','video');
create table public.sessoes_captacao(id uuid primary key, cliente_id uuid not null, qtd_fotos integer, qtd_videos integer);
create table public.galerias(
  id uuid primary key, sessao_id uuid references public.sessoes_captacao(id), provedor text not null,
  arquivada_em timestamptz, permite_download boolean not null default true, capa_item_id uuid
);
create table public.galeria_itens(
  id uuid primary key, galeria_id uuid references public.galerias(id) on delete cascade,
  tipo public.tipo_midia_captacao, nome text, caminho text, tipo_mime text, tamanho_bytes bigint, miniatura_caminho text, poster_caminho text,
  largura integer, altura integer, ordem integer, enviado_por uuid, pronto boolean not null
);
create table public.links_galeria(
  id uuid primary key, galeria_id uuid references public.galerias(id) on delete cascade, revogado_em timestamptz, token_hash text
);

insert into public.sessoes_captacao values ('00000000-0000-0000-0000-000000000401','00000000-0000-0000-0000-000000000301',0,0);
insert into public.galerias(id,sessao_id,provedor) values
  ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000401','storage');
