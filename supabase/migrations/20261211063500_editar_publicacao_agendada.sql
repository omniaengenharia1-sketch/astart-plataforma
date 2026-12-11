-- Edita conteúdo e horário juntos, sem alterar a fila nem os destinos.
-- O laco de publicacao trava a mesma linha ao iniciar o envio.
CREATE OR REPLACE FUNCTION public.publicacao(p_post uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select jsonb_build_object(
           'id',            p.id,
           'clienteId',     p.cliente_id,
           'titulo',        p.titulo_interno,
           'tipo',          p.tipo,
           'legenda',       p.legenda,
           'hashtags',      p.hashtags,
           'noComentario',  p.hashtags_no_comentario,
           'quando',        p.agendado_para,
           'fusoHorario',   c.fuso_horario,
           'status',        p.status,
           'erro',          p.erro_mensagem,
           'contas',        (
             select coalesce(jsonb_agg(a.conta_social_id), '[]'::jsonb)
               from public.post_alvos a where a.post_id = p.id
           ),
           'midias',        public.midias_do_post(p.id)
         )
    from public.posts p
    join public.clientes c on c.id = p.cliente_id
   where p.id = p_post
     and public.usuario_ve_cliente(p.cliente_id);
$function$;

create or replace function public.editar_publicacao_agendada(
  p_post uuid, p_titulo text, p_legenda text, p_hashtags text,
  p_no_comentario boolean, p_quando_local timestamp without time zone default null
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_post public.posts%rowtype;
  v_quando timestamptz;
  v_fuso text;
begin
  if public.usuario_edita() is not true then
    raise exception 'Você não tem permissão para editar publicação.';
  end if;

  select p.* into v_post from public.posts p
    where p.id = p_post and public.usuario_ve_cliente(p.cliente_id)
    for update;
  if not found then raise exception 'Publicação não encontrada.'; end if;
  if v_post.status <> 'agendado' then
    raise exception 'Esta publicação não está mais programada. Atualize a fila para conferir o status.';
  end if;
  if v_post.agendado_para <= clock_timestamp() then
    raise exception 'O horário programado já chegou. Atualize a fila para conferir o status.';
  end if;
  if nullif(btrim(p_titulo), '') is null or p_legenda is null
     or p_hashtags is null or p_no_comentario is null then
    raise exception 'Preencha o nome e revise os campos da publicação.';
  end if;

  v_quando := v_post.agendado_para;
  if p_quando_local is not null then
    select c.fuso_horario into strict v_fuso
      from public.clientes c where c.id = v_post.cliente_id;
    v_quando := p_quando_local at time zone v_fuso;
    if v_quando at time zone v_fuso <> p_quando_local then
      raise exception 'Esse horário não existe no fuso do cliente. Escolha outro.';
    end if;
    if not isfinite(v_quando) or v_quando <= clock_timestamp() then
      raise exception 'Escolha uma data e hora futuras.';
    end if;
  end if;

  update public.posts set
    titulo_interno = btrim(p_titulo),
    legenda = p_legenda,
    hashtags = btrim(p_hashtags),
    hashtags_no_comentario = p_no_comentario,
    agendado_para = v_quando,
    atualizado_em = now()
  where id = p_post;

  return v_quando;
end;
$$;

revoke all on function public.editar_publicacao_agendada(uuid, text, text, text, boolean, timestamp without time zone) from public, anon;
grant execute on function public.editar_publicacao_agendada(uuid, text, text, text, boolean, timestamp without time zone) to authenticated;
