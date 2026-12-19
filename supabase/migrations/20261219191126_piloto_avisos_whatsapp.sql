-- Canal separado: não altera a fila nem o worker de e-mail. Sem cron e sem backfill.
begin;

create table public.tarefa_whatsapp_envios (
  aviso_id uuid primary key references public.tarefa_avisos(id) on delete cascade,
  estado text not null default 'reservado'
    check (estado in ('reservado', 'aceito', 'rejeitado', 'incerto')),
  reservado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
alter table public.tarefa_whatsapp_envios enable row level security;
revoke all on public.tarefa_whatsapp_envios from public, anon, authenticated;
grant select, insert, update on public.tarefa_whatsapp_envios to service_role;

create function public.reservar_tarefa_whatsapp(p_pessoa uuid, p_inicio timestamptz)
returns table(aviso_id uuid, tarefa_id uuid, titulo text, prazo date)
language sql
security invoker
set search_path = ''
as $$
  with elegiveis as materialized (
    select a.id, t.id as tarefa_id, t.titulo, t.prazo
    from public.tarefa_avisos a
    join public.tarefas t on t.id = a.tarefa_id
    join public.perfis p on p.user_id = a.para_id
    where a.tipo = 'atribuida'
      and a.para_id = p_pessoa and t.responsavel_id = p_pessoa
      and p.ativo and t.concluido_em is null
      and t.criado_em >= p_inicio and a.criado_em >= p_inicio
      and a.criado_em >= now() - interval '15 minutes'
      and not exists (select 1 from public.tarefa_whatsapp_envios e where e.aviso_id = a.id)
    order by a.criado_em, a.id
    limit 10
  ), reservadas as (
    insert into public.tarefa_whatsapp_envios(aviso_id)
    select id from elegiveis
    on conflict (aviso_id) do nothing
    returning aviso_id
  )
  select e.id, e.tarefa_id, e.titulo, e.prazo
  from elegiveis e join reservadas r on r.aviso_id = e.id;
$$;

revoke all on function public.reservar_tarefa_whatsapp(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.reservar_tarefa_whatsapp(uuid, timestamptz) to service_role;
commit;
