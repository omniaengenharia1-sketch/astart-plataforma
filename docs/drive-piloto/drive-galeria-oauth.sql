-- Staging only. Apply after drive-galeria-piloto.sql.
begin;
create table astart_drive_private.oauth_pendente (
  estado_hash text primary key check (estado_hash ~ '^[A-Za-z0-9_-]{43}$'),
  sessao uuid not null unique references auth.sessions(id) on delete cascade,
  verificador text not null check (verificador ~ '^[A-Za-z0-9_-]{43}$'),
  vence_em timestamptz not null
);
create table astart_drive_private.oauth_conexao (
  singleton boolean primary key default true check (singleton),
  raiz text not null check (raiz ~ '^[A-Za-z0-9_-]{10,200}$'),
  token_cifrado text not null check (token_cifrado ~ '^v1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]+$' and length(token_cifrado) between 43 and 5520),
  vinculada_por uuid not null,
  vinculada_em timestamptz not null default now()
);
alter table astart_drive_private.oauth_pendente enable row level security;
alter table astart_drive_private.oauth_conexao enable row level security;
revoke all on table astart_drive_private.oauth_pendente, astart_drive_private.oauth_conexao
  from public, anon, authenticated, service_role;

create function astart_drive_private.admin_sessao(p_sessao uuid)
returns uuid language sql stable security invoker set search_path = '' as $$
  select p.user_id from public.perfis p
   where p.user_id = astart_drive_private.usuario_sessao(p_sessao)
     and p.ativo and p.papel = 'admin'
$$;
revoke all on function astart_drive_private.admin_sessao(uuid) from public, anon, authenticated, service_role;

create function public.drive_oauth_iniciar(p_sessao uuid,p_estado_hash text,p_verificador text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if astart_drive_private.admin_sessao(p_sessao) is null then
    raise exception 'Sessão não autorizada.' using errcode = '42501';
  end if;
  delete from astart_drive_private.oauth_pendente where vence_em <= now();
  insert into astart_drive_private.oauth_pendente(estado_hash,sessao,verificador,vence_em)
  values (p_estado_hash,p_sessao,p_verificador,now()+interval '10 minutes')
  on conflict (sessao) do update set estado_hash=excluded.estado_hash,
    verificador=excluded.verificador,vence_em=excluded.vence_em;
end
$$;

create function public.drive_oauth_consumir(p_sessao uuid,p_estado_hash text)
returns text language sql security definer set search_path = '' as $$
  delete from astart_drive_private.oauth_pendente
  where sessao = p_sessao and estado_hash = p_estado_hash and vence_em > now()
    and astart_drive_private.admin_sessao(p_sessao) is not null
  returning verificador
$$;

-- Call only after validating the exact private root with the new grant. AES-GCM outside SQL.
-- Disallow changing the configured root or enabling the feature in this operation.
create function public.drive_oauth_salvar(p_sessao uuid,p_raiz text,p_token_cifrado text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_admin uuid := astart_drive_private.admin_sessao(p_sessao);
begin
  if v_admin is null then raise exception 'Sessão não autorizada.' using errcode = '42501'; end if;
  insert into astart_drive_private.oauth_conexao as c (raiz,token_cifrado,vinculada_por)
    values(p_raiz,p_token_cifrado,v_admin)
  on conflict (singleton) do update set token_cifrado=excluded.token_cifrado,
    vinculada_por=excluded.vinculada_por,vinculada_em=now() where c.raiz=excluded.raiz;
  if not found then raise exception 'A pasta configurada é diferente.' using errcode = '22023'; end if;
end
$$;

create function public.drive_oauth_ler()
returns table(raiz text,token_cifrado text) language sql stable security definer set search_path = '' as $$
  select c.raiz,c.token_cifrado from astart_drive_private.oauth_conexao c
$$;
revoke all on function public.drive_oauth_iniciar(uuid,text,text),public.drive_oauth_consumir(uuid,text),
  public.drive_oauth_salvar(uuid,text,text),public.drive_oauth_ler() from public, anon, authenticated, service_role;
grant execute on function public.drive_oauth_iniciar(uuid,text,text),public.drive_oauth_consumir(uuid,text),
  public.drive_oauth_salvar(uuid,text,text),public.drive_oauth_ler() to service_role;
commit;
