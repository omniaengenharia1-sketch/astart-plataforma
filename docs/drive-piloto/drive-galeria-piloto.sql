-- Review candidate only. Keep outside supabase/migrations until deployment review.
begin;

create schema astart_drive_private;
revoke all on schema astart_drive_private from public, anon, authenticated, service_role;

create table astart_drive_private.config (
  singleton boolean primary key default true check (singleton),
  novas_galerias boolean not null default false
);
insert into astart_drive_private.config default values;

create table astart_drive_private.galerias (
  galeria_id uuid primary key references public.galerias(id) on delete cascade,
  pasta_id text unique check (pasta_id ~ '^[A-Za-z0-9_-]{10,200}$')
);
create table astart_drive_private.originais (
  item_id uuid primary key references public.galeria_itens(id) on delete cascade,
  arquivo_id text not null unique check (arquivo_id ~ '^[A-Za-z0-9_-]{10,200}$')
);
alter table astart_drive_private.config enable row level security;
alter table astart_drive_private.galerias enable row level security;
alter table astart_drive_private.originais enable row level security;
revoke all on all tables in schema astart_drive_private from public, anon, authenticated, service_role;

create function astart_drive_private.marcar_nova_galeria()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.provedor = 'storage' and exists (
    select 1 from astart_drive_private.config c where c.novas_galerias
  ) then
    insert into astart_drive_private.galerias(galeria_id) values (new.id);
  end if;
  return new;
end
$$;
revoke all on function astart_drive_private.marcar_nova_galeria() from public, anon, authenticated, service_role;
create trigger marcar_nova_galeria_drive
after insert on public.galerias
for each row execute function astart_drive_private.marcar_nova_galeria();

create function astart_drive_private.usuario_sessao(p_sessao uuid)
returns uuid language sql stable security invoker set search_path = '' as $$
  select s.user_id from auth.sessions s
   where s.id = p_sessao and (s.not_after is null or s.not_after > now())
$$;
create function astart_drive_private.editor_sessao(p_sessao uuid)
returns uuid language sql stable security invoker set search_path = '' as $$
  select p.user_id from public.perfis p
   where p.user_id = astart_drive_private.usuario_sessao(p_sessao)
     and p.ativo and p.papel in ('admin', 'operacao')
$$;
revoke all on all functions in schema astart_drive_private from public, anon, authenticated, service_role;

-- NO row for previous/ineligible galleries; a row with NULL pasta_id is eligible.
create function public.drive_galeria_destino(p_galeria uuid, p_sessao uuid)
returns table (pasta_id text) language sql stable security definer set search_path = '' as $$
  select d.pasta_id from astart_drive_private.galerias d
  join public.galerias g on g.id = d.galeria_id
  where d.galeria_id = p_galeria and g.arquivada_em is null
    and astart_drive_private.editor_sessao(p_sessao) is not null
$$;

-- Persist a Google-generated folder ID before attempting creation, allowing retries.
-- On a concurrent bind, use the returned existing value, NOT the offered p_pasta.
create function public.drive_galeria_vincular_pasta(p_galeria uuid, p_sessao uuid, p_pasta text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_pasta text;
begin
  if p_pasta is null or p_pasta !~ '^[A-Za-z0-9_-]{10,200}$'
     or astart_drive_private.editor_sessao(p_sessao) is null then
    raise exception 'Pasta ou sessão inválida.' using errcode = '22023';
  end if;
  perform 1 from public.galerias g where g.id = p_galeria and g.arquivada_em is null for update;
  if not found then raise exception 'Galeria indisponível.' using errcode = '42501'; end if;

  update astart_drive_private.galerias d set pasta_id = coalesce(d.pasta_id, p_pasta)
  where d.galeria_id = p_galeria returning d.pasta_id into v_pasta;
  if not found then raise exception 'Galeria fora do piloto.' using errcode = '42501'; end if;
  return v_pasta;
end
$$;

-- Call only once Drive file ID/parent/size/MIME have been verified server-side.
-- p_item is a stable UUID reserved in the application's upload ticket, not a user-chosen ID.
create function public.drive_galeria_confirmar_item(
  p_galeria uuid, p_sessao uuid, p_item uuid, p_pasta text, p_arquivo text,
  p_nome text, p_mime text, p_bytes bigint, p_miniatura text,
  p_largura integer default null, p_altura integer default null
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_editor uuid; v_sessao_captacao uuid; v_item record; v_ordem integer;
begin
  v_editor := astart_drive_private.editor_sessao(p_sessao);
  if v_editor is null then raise exception 'Sessão não autorizada.' using errcode = '42501'; end if;
  if p_item is null or p_pasta is null or p_arquivo is null or p_arquivo = p_pasta
     or p_arquivo !~ '^[A-Za-z0-9_-]{10,200}$' or nullif(btrim(p_nome),'') is null
     or p_bytes is null or p_bytes <= 0
     or p_mime is null or p_mime not in ('image/jpeg','image/png','image/webp','image/avif','image/heic','image/heif')
     or p_miniatura is null or p_miniatura not like (p_galeria::text || '/%')
     or p_miniatura ~ '(^|/)[.]{1,2}(/|$)|[[:cntrl:]]'
     or p_largura <= 0 or p_altura <= 0 then
    raise exception 'Metadados inválidos.' using errcode = '22023';
  end if;

  select g.sessao_id into v_sessao_captacao
    from public.galerias g join astart_drive_private.galerias d on d.galeria_id = g.id
   where g.id = p_galeria and g.arquivada_em is null and d.pasta_id = p_pasta
   for update of g;
  if not found then raise exception 'Galeria indisponível.' using errcode = '42501'; end if;
  -- Lock in the same per-capture order for concurrent uploads to sibling albums.
  perform 1 from public.sessoes_captacao s where s.id = v_sessao_captacao for update;

  select i.galeria_id, i.enviado_por, o.arquivo_id, i.tamanho_bytes, i.tipo_mime into v_item
    from public.galeria_itens i left join astart_drive_private.originais o on o.item_id = i.id
   where i.id = p_item;
  if found then
    if v_item.galeria_id = p_galeria and v_item.enviado_por = v_editor
       and v_item.arquivo_id = p_arquivo and v_item.tamanho_bytes = p_bytes
       and v_item.tipo_mime = p_mime then return p_item; end if;
    raise exception 'Item já utilizado.' using errcode = '23505';
  end if;

  select coalesce(max(i.ordem),0) + 1 into v_ordem
    from public.galeria_itens i where i.galeria_id = p_galeria;
  insert into public.galeria_itens (
    id, galeria_id, tipo, nome, caminho, tipo_mime, tamanho_bytes, miniatura_caminho,
    largura, altura, ordem, enviado_por, pronto
  ) values (
    p_item, p_galeria, 'foto', p_nome, p_galeria::text || '/drive/' || p_item::text,
    p_mime, p_bytes, p_miniatura, p_largura, p_altura, v_ordem, v_editor, true
  );
  insert into astart_drive_private.originais(item_id,arquivo_id) values (p_item,p_arquivo);
  update public.galerias set capa_item_id = p_item where id = p_galeria and capa_item_id is null;

  update public.sessoes_captacao s
     set qtd_fotos = c.fotos, qtd_videos = c.videos
    from (
      select count(*) filter (where i.tipo = 'foto') as fotos,
             count(*) filter (where i.tipo = 'video') as videos
        from public.galeria_itens i join public.galerias g on g.id = i.galeria_id
       where g.sessao_id = v_sessao_captacao and i.pronto
    ) c
   where s.id = v_sessao_captacao;
  return p_item;
end
$$;

create function public.drive_galeria_original_por_link(p_galeria uuid, p_item uuid, p_link uuid, p_baixar boolean)
returns table (arquivo_id text, pasta_id text, nome text, mime text, bytes bigint)
language sql stable security definer set search_path = '' as $$
  select o.arquivo_id, d.pasta_id, i.nome, i.tipo_mime, i.tamanho_bytes
    from public.links_galeria l
    join public.galerias g on g.id = l.galeria_id
    join public.galeria_itens i on i.galeria_id = g.id
    join astart_drive_private.galerias d on d.galeria_id = g.id
    join astart_drive_private.originais o on o.item_id = i.id
   where l.id = p_link and g.id = p_galeria and i.id = p_item
     and l.revogado_em is null and g.arquivada_em is null and i.pronto and d.pasta_id is not null
     and p_baixar is not null and (not p_baixar or g.permite_download)
$$;

-- During ticket issuance: derive the UUID from the real bearer token, not from
-- request JSON, and ensure that this exact operation is currently authorized.
create function public.drive_galeria_autorizar_link(p_token text, p_galeria uuid, p_item uuid, p_baixar boolean)
returns uuid language sql stable security definer set search_path = '' as $$
  select l.id from public.links_galeria l
  where length(p_token) between 16 and 512
    and l.galeria_id = p_galeria and l.revogado_em is null
    and l.token_hash = encode(extensions.digest(p_token,'sha256'),'hex')
    and exists (
      select 1 from public.drive_galeria_original_por_link(p_galeria,p_item,l.id,p_baixar)
    )
$$;

create function public.drive_galeria_original_por_sessao(p_galeria uuid, p_item uuid, p_sessao uuid, p_baixar boolean)
returns table (arquivo_id text, pasta_id text, nome text, mime text, bytes bigint)
language sql stable security definer set search_path = '' as $$
  select o.arquivo_id, d.pasta_id, i.nome, i.tipo_mime, i.tamanho_bytes
    from public.galerias g
    join public.sessoes_captacao s on s.id = g.sessao_id
    join public.galeria_itens i on i.galeria_id = g.id
    join astart_drive_private.galerias d on d.galeria_id = g.id
    join astart_drive_private.originais o on o.item_id = i.id
    cross join lateral (select astart_drive_private.usuario_sessao(p_sessao) as id) u
   where g.id = p_galeria and i.id = p_item and i.pronto and d.pasta_id is not null
     and u.id is not null and p_baixar is not null
     and (
       exists (select 1 from public.perfis p where p.user_id = u.id and p.ativo)
       or (
         g.arquivada_em is null and (not p_baixar or g.permite_download)
         and exists (select 1 from public.clientes_usuarios c
                     where c.user_id = u.id and c.cliente_id = s.cliente_id and c.ativo)
         and public.cliente_tem_modulo(s.cliente_id,'galeria')
       )
     )
$$;

revoke all on function public.drive_galeria_destino(uuid,uuid),
  public.drive_galeria_vincular_pasta(uuid,uuid,text),
  public.drive_galeria_confirmar_item(uuid,uuid,uuid,text,text,text,text,bigint,text,integer,integer),
  public.drive_galeria_original_por_link(uuid,uuid,uuid,boolean),
  public.drive_galeria_autorizar_link(text,uuid,uuid,boolean),
  public.drive_galeria_original_por_sessao(uuid,uuid,uuid,boolean)
from public,anon,authenticated,service_role;
grant execute on function public.drive_galeria_destino(uuid,uuid),
  public.drive_galeria_vincular_pasta(uuid,uuid,text),
  public.drive_galeria_confirmar_item(uuid,uuid,uuid,text,text,text,text,bigint,text,integer,integer),
  public.drive_galeria_original_por_link(uuid,uuid,uuid,boolean),
  public.drive_galeria_autorizar_link(text,uuid,uuid,boolean),
  public.drive_galeria_original_por_sessao(uuid,uuid,uuid,boolean)
to service_role;

commit;
