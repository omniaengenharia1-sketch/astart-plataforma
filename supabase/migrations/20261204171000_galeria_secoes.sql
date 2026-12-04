-- Seções opcionais de uma entrega. Não muda links, arquivos nem a capa.
create table public.galeria_secoes (
  id uuid primary key default gen_random_uuid(),
  galeria_id uuid not null references public.galerias(id) on delete cascade,
  nome text not null check (nome = btrim(nome) and char_length(nome) between 1 and 60),
  criada_em timestamptz not null default now(),
  unique (id, galeria_id)
);
create unique index galeria_secoes_nome_unico
  on public.galeria_secoes (galeria_id, lower(nome));

alter table public.galeria_secoes enable row level security;
revoke all on public.galeria_secoes from public, anon, authenticated;
grant select, insert on public.galeria_secoes to authenticated;
grant select on public.galeria_secoes to service_role;

-- Delega a visibilidade à mesma galeria, já protegida por RLS.
create policy galeria_secoes_le on public.galeria_secoes
  for select to authenticated
  using (exists (select 1 from public.galerias g where g.id = galeria_id));
create policy galeria_secoes_cria on public.galeria_secoes
  for insert to authenticated with check (
    (select public.usuario_edita())
    and exists (select 1 from public.galerias g where g.id = galeria_id)
  );

alter table public.galeria_itens add column secao_id uuid;
alter table public.galeria_itens add constraint galeria_itens_secao_da_mesma_galeria
  foreign key (secao_id, galeria_id) references public.galeria_secoes (id, galeria_id)
  on delete set null (secao_id);
create index galeria_itens_secao_idx on public.galeria_itens (secao_id) where secao_id is not null;

create function public.mover_itens_galeria_para_secao(
  p_galeria uuid, p_itens uuid[], p_secao uuid
)
returns integer
language plpgsql security invoker set search_path = ''
as $$
declare
  esperado integer;
  movidos integer;
begin
  if not coalesce(public.usuario_edita(), false) then
    raise exception 'Sem permissão para organizar esta galeria.' using errcode='42501';
  end if;
  esperado := coalesce(cardinality(p_itens), 0);
  if esperado < 1 or esperado > 1000 then
    raise exception 'Selecione de 1 a 1.000 itens por vez.';
  end if;
  update public.galeria_itens
  set secao_id = p_secao
  where galeria_id = p_galeria and id = any(p_itens) and pronto;
  get diagnostics movidos = row_count;
  if movidos <> esperado then
    raise exception 'Alguns itens não pertencem a esta galeria ou não estão disponíveis.';
  end if;
  return movidos;
end;
$$;
revoke execute on function public.mover_itens_galeria_para_secao(uuid, uuid[], uuid) from public, anon;
grant execute on function public.mover_itens_galeria_para_secao(uuid, uuid[], uuid) to authenticated;

-- Para o link público, a função Edge valida o token antes de chamar esta
-- consulta com o id devolvido pela validação. Não expõe caminhos ou URLs.
create function public.secoes_do_album(p_galeria uuid)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'secoes', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'nome', s.nome) order by s.criada_em, s.id)
      from public.galeria_secoes s where s.galeria_id = p_galeria
    ), '[]'::jsonb),
    'porItem', coalesce((
      select jsonb_object_agg(i.id, i.secao_id)
      from public.galeria_itens i
      where i.galeria_id = p_galeria and i.pronto and i.secao_id is not null
    ), '{}'::jsonb)
  );
$$;
revoke execute on function public.secoes_do_album(uuid) from public, anon, authenticated;
grant execute on function public.secoes_do_album(uuid) to service_role;
