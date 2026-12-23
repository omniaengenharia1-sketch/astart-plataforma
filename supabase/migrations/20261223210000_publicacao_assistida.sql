-- Recursos nativos (figurinha, música do catálogo): preparar e lembrar, NUNCA enviar pelo worker.
create table public.publicacoes_assistidas (
  post_id uuid primary key references public.posts(id) on delete restrict,
  conta_id uuid not null references public.contas_sociais(id),
  link_url text check (link_url is null or (length(link_url) <= 2048 and link_url ~ '^https://[^[:space:]]+$')),
  texto_link text check (texto_link is null or length(texto_link) <= 100),
  mencao text check (mencao is null or length(mencao) <= 200),
  enquete text check (enquete is null or length(enquete) <= 500),
  localizacao text check (localizacao is null or length(localizacao) <= 200),
  musica text check (musica is null or length(musica) <= 300),
  estado text not null default 'rascunho' check (estado in ('rascunho','pendente','concluida','cancelada')),
  tarefa_id uuid references public.tarefas(id) on delete set null,
  quando timestamptz,
  concluido_em timestamptz,
  concluido_por uuid references auth.users(id) on delete set null,
  criado_em timestamptz not null default now(),
  check (estado = 'rascunho' or estado = 'cancelada' or quando is not null)
);
alter table public.publicacoes_assistidas enable row level security;
revoke all on public.publicacoes_assistidas from public, anon, authenticated;
grant select on public.publicacoes_assistidas to authenticated;
grant all on public.publicacoes_assistidas to service_role;
create policy assistida_le on public.publicacoes_assistidas for select to authenticated
  using (public.usuario_ativo() and exists (select 1 from public.posts p where p.id=post_id and public.usuario_ve_cliente(p.cliente_id)));
-- The post stays a draft even at completion. Do not fake a Meta publication.
create or replace function public.bloquear_envio_assistido() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  if new.status <> 'rascunho' and exists(select 1 from public.publicacoes_assistidas x where x.post_id=new.id) then
    raise exception 'Esta publicação precisa ser finalizada no Instagram e não pode ser enviada automaticamente.';
  end if;
  if new.agendado_para is distinct from old.agendado_para and exists(select 1 from public.publicacoes_assistidas x where x.post_id=new.id and x.estado='pendente') then
    raise exception 'A data do lembrete assistido não pode ser alterada pela agenda automática.';
  end if;
  return new;
end; $$;
revoke all on function public.bloquear_envio_assistido() from public,anon,authenticated;
create trigger posts_bloquear_envio_assistido before update of status,agendado_para on public.posts
  for each row execute function public.bloquear_envio_assistido();

create or replace function public.bloquear_alvo_assistido() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
begin
  -- Lock the same post as scheduling; older UI may attempt to add a destination.
  perform 1 from public.posts p where p.id=new.post_id for update;
  if exists(select 1 from public.publicacoes_assistidas x where x.post_id=new.post_id) then
    raise exception 'Publicação assistida não recebe destino automático.';
  end if;
  return new;
end; $$;
revoke all on function public.bloquear_alvo_assistido() from public,anon,authenticated;
create trigger alvos_bloquear_assistido before insert or update of post_id on public.post_alvos
  for each row execute function public.bloquear_alvo_assistido();

create function public.criar_publicacao_assistida(
  p_cliente uuid,p_titulo text,p_tipo public.tipo_post,p_legenda text,p_hashtags text,p_conta uuid,
  p_link text,p_texto_link text,p_mencao text,p_enquete text,p_localizacao text,p_musica text
) returns uuid language plpgsql security definer set search_path=public,pg_temp as $$
declare v_post uuid;
begin
  if not public.usuario_edita() or not public.usuario_ve_cliente(p_cliente)
    or not public.cliente_tem_modulo(p_cliente,'publicacao') then raise exception 'Sem permissão para criar publicação.'; end if;
  if not exists(select 1 from public.contas_sociais c where c.id=p_conta and c.cliente_id=p_cliente and c.plataforma='instagram' and c.ativo) then
    raise exception 'Escolha uma conta do Instagram deste cliente.';
  end if;
  if p_tipo <> 'story' and (nullif(btrim(p_link),'') is not null or nullif(btrim(p_mencao),'') is not null or nullif(btrim(p_enquete),'') is not null or nullif(btrim(p_localizacao),'') is not null) then
    raise exception 'Figurinhas são instruções para Stories.';
  end if;
  if coalesce(nullif(btrim(p_link),''),nullif(btrim(p_mencao),''),nullif(btrim(p_enquete),''),nullif(btrim(p_localizacao),''),nullif(btrim(p_musica),'')) is null then
    raise exception 'Informe o recurso que precisa ser finalizado.';
  end if;
  v_post := (public.criar_publicacao(p_cliente,p_titulo,p_tipo,p_legenda,p_hashtags,false,null)->>'id')::uuid;
  insert into public.publicacoes_assistidas(post_id,conta_id,link_url,texto_link,mencao,enquete,localizacao,musica)
    values(v_post,p_conta,nullif(btrim(p_link),''),nullif(btrim(p_texto_link),''),nullif(btrim(p_mencao),''),nullif(btrim(p_enquete),''),nullif(btrim(p_localizacao),''),nullif(btrim(p_musica),''));
  return v_post;
end; $$;
revoke all on function public.criar_publicacao_assistida(uuid,text,public.tipo_post,text,text,uuid,text,text,text,text,text,text) from public,anon;
grant execute on function public.criar_publicacao_assistida(uuid,text,public.tipo_post,text,text,uuid,text,text,text,text,text,text) to authenticated;

-- Use the scheduler already deployed for task notices; queue one self-reminder at the exact chosen time.
create function public.programar_publicacao_assistida(p_post uuid,p_quando timestamp,p_titulo text,p_legenda text,p_hashtags text)
returns timestamptz language plpgsql security definer set search_path=public,pg_temp as $$
declare v_post public.posts%rowtype; v_a public.publicacoes_assistidas%rowtype; v_fuso text; v_quando timestamptz; v_tarefa uuid; v_min int;
begin
  if not public.usuario_edita() then raise exception 'Sem permissão para programar.'; end if;
  select * into v_post from public.posts where id=p_post for update;
  if not found or not public.usuario_ve_cliente(v_post.cliente_id) then raise exception 'Publicação não encontrada.'; end if;
  select * into v_a from public.publicacoes_assistidas where post_id=p_post for update;
  if not found then raise exception 'Publicação assistida não encontrada.'; end if;
  if v_a.estado = 'pendente' then return v_a.quando; end if;
  if v_a.estado <> 'rascunho' then raise exception 'Esta publicação já foi encerrada.'; end if;
  select fuso_horario into v_fuso from public.clientes where id=v_post.cliente_id;
  v_quando := p_quando at time zone v_fuso;
  if v_quando is null or v_quando < now() - interval '2 minutes' then raise exception 'Escolha uma data e hora futura.'; end if;
  select minimo into v_min from public.limites_de_midia(v_post.tipo);
  if (select count(*) from public.post_midias where post_id=p_post) < v_min then raise exception 'Anexe os arquivos antes de salvar.'; end if;
  if not exists(select 1 from public.contas_sociais where id=v_a.conta_id and cliente_id=v_post.cliente_id and plataforma='instagram' and ativo) then raise exception 'A conta do Instagram não está ativa.'; end if;
  update public.posts set titulo_interno=btrim(p_titulo),legenda=coalesce(p_legenda,''),hashtags=coalesce(p_hashtags,''),agendado_para=v_quando where id=p_post;
  v_tarefa := public.criar_tarefa(left('Finalizar no Instagram: ' || p_titulo,200),null,auth.uid(),v_post.cliente_id,
    (v_quando at time zone v_fuso)::date,
    'Adicione as figurinhas ou a música no Instagram. Abra a fila de publicação da Astart: https://app.astartstudio.com.br/fila');
  insert into public.tarefa_avisos(tarefa_id,para_id,tipo,tentar_em) values(v_tarefa,auth.uid(),'atribuida',v_quando) on conflict do nothing;
  update public.publicacoes_assistidas set estado='pendente',quando=v_quando,tarefa_id=v_tarefa where post_id=p_post;
  return v_quando;
end; $$;
revoke all on function public.programar_publicacao_assistida(uuid,timestamp,text,text,text) from public,anon;
grant execute on function public.programar_publicacao_assistida(uuid,timestamp,text,text,text) to authenticated;

create function public.encerrar_publicacao_assistida(p_post uuid,p_concluida boolean)
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare v_a public.publicacoes_assistidas%rowtype; v_cliente uuid; v_final uuid;
begin
  if not public.usuario_edita() then raise exception 'Sem permissão para encerrar.'; end if;
  select cliente_id into v_cliente from public.posts where id=p_post for update;
  if not found or not public.usuario_ve_cliente(v_cliente) then raise exception 'Publicação não encontrada.'; end if;
  select * into v_a from public.publicacoes_assistidas where post_id=p_post for update;
  if not found or v_a.estado not in ('rascunho','pendente') then raise exception 'Publicação já encerrada.'; end if;
  if p_concluida and v_a.estado <> 'pendente' then raise exception 'Salve a preparação antes de confirmar.'; end if;
  -- A pending reminder that hasn't been picked up must not fire after completion.
  update public.tarefa_avisos set desistiu_em=now() where tarefa_id=v_a.tarefa_id and enviado_em is null and reservado_em is null;
  if v_a.tarefa_id is not null then
    select id into v_final from public.tarefa_colunas where final order by ordem limit 1;
    if v_final is not null then
      update public.tarefas set coluna_id=v_final,concluido_em=now(),atualizado_em=now() where id=v_a.tarefa_id;
    else
      update public.tarefas set concluido_em=now(),atualizado_em=now() where id=v_a.tarefa_id;
    end if;
  end if;
  update public.publicacoes_assistidas set estado=case when p_concluida then 'concluida' else 'cancelada' end,
    concluido_em=now(),concluido_por=auth.uid() where post_id=p_post;
end; $$;
revoke all on function public.encerrar_publicacao_assistida(uuid,boolean) from public,anon;
grant execute on function public.encerrar_publicacao_assistida(uuid,boolean) to authenticated;

create function public.listar_publicacoes_assistidas(p_cliente uuid default null)
returns jsonb language sql stable security invoker set search_path=public,pg_temp as $$
 select coalesce(jsonb_agg(jsonb_build_object(
  'id',p.id,'clienteId',p.cliente_id,'clienteNome',c.nome,'titulo',p.titulo_interno,'tipo',p.tipo,
  'legenda',p.legenda,'hashtags',p.hashtags,'conta',cs.nome_exibicao,'quando',a.quando,'estado',a.estado,
  'link',a.link_url,'textoLink',a.texto_link,'mencao',a.mencao,'enquete',a.enquete,'localizacao',a.localizacao,'musica',a.musica
 ) order by a.quando nulls last),'[]'::jsonb)
 from public.publicacoes_assistidas a join public.posts p on p.id=a.post_id join public.clientes c on c.id=p.cliente_id
 join public.contas_sociais cs on cs.id=a.conta_id
 where public.usuario_ativo() and (p_cliente is null or p.cliente_id=p_cliente);
$$;
revoke all on function public.listar_publicacoes_assistidas(uuid) from public,anon;
grant execute on function public.listar_publicacoes_assistidas(uuid) to authenticated;
