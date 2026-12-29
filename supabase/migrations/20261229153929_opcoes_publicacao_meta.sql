-- Opções opcionais por formato. Nenhum post existente muda sua publicação.
alter table public.posts add column meta_opcoes jsonb not null default '{}'::jsonb;
alter table public.posts add constraint meta_opcoes_objeto check (jsonb_typeof(meta_opcoes) = 'object' and length(meta_opcoes::text) <= 12000);

create or replace function public.salvar_opcoes_meta(p_post uuid, p_opcoes jsonb)
returns text language plpgsql security definer set search_path='' as $$
declare
  p public.posts%rowtype;
  k text;
  anterior text;
  caminho text;
  j jsonb;
  n text;
begin
  if public.usuario_edita() is not true then raise exception 'Sem permissão para editar publicação.'; end if;
  select * into p from public.posts where id=p_post and public.usuario_ve_cliente(cliente_id) for update;
  if not found then raise exception 'Publicação não encontrada.'; end if;
  if p.status not in ('rascunho','agendado') or (p.status='agendado' and p.agendado_para <= clock_timestamp())
     or exists(select 1 from public.post_alvos where post_id=p_post and estado<>'pendente') then
    raise exception 'A publicação já está em processamento ou não pode ser editada.';
  end if;
  if p_opcoes is null or jsonb_typeof(p_opcoes)<>'object' or length(p_opcoes::text)>12000 then raise exception 'Opções inválidas.'; end if;
  if p_opcoes<>'{}' and not exists(select 1 from public.post_alvos a join public.contas_sociais c on c.id=a.conta_social_id where a.post_id=p_post and c.plataforma='instagram') then raise exception 'Selecione uma conta Instagram.'; end if;
  for k in select jsonb_object_keys(p_opcoes) loop
    if not (case k
      when 'capa_caminho' then p.tipo='reel'
      when 'quadro_ms' then p.tipo='reel'
      when 'feed' then p.tipo='reel'
      when 'audio_nome' then p.tipo='reel'
      when 'alt_text' then p.tipo='imagem'
      when 'local_id' then p.tipo in ('imagem','reel','carrossel')
      when 'colaboradores' then p.tipo in ('imagem','reel','carrossel')
      when 'pessoas' then p.tipo in ('imagem','reel','story')
      else false end) then raise exception 'Opção não aceita neste formato: %', k; end if;
  end loop;
  anterior := p.meta_opcoes->>'capa_caminho'; caminho := p_opcoes->>'capa_caminho';
  if p_opcoes ? 'capa_caminho' and (jsonb_typeof(p_opcoes->'capa_caminho')<>'string' or caminho is null or
     caminho !~ ('^'||p.cliente_id::text||'/'||p_post::text||'/capa-[0-9a-f-]{36}\.jpg$') or
     not exists(select 1 from storage.objects o where o.bucket_id='midias-posts' and o.name=caminho and o.metadata->>'mimetype'='image/jpeg'
       and case when o.metadata->>'size' ~ '^[0-9]+$' then (o.metadata->>'size')::bigint between 1 and 8000000 else false end))
  then raise exception 'Anexe uma imagem JPEG válida de até 8 MB nesta publicação.'; end if;
  if p_opcoes ? 'quadro_ms' and (jsonb_typeof(p_opcoes->'quadro_ms')<>'number' or (p_opcoes->>'quadro_ms') !~ '^[0-9]+$' or
    (p_opcoes->>'quadro_ms')::numeric > 86400000 or p_opcoes ? 'capa_caminho' or
    not exists(select 1 from public.post_midias where post_id=p_post and mime like 'video/%' and duracao_segundos*1000>(p_opcoes->>'quadro_ms')::numeric)) then raise exception 'Escolha um quadro dentro do vídeo, sem outra capa.'; end if;
  if p_opcoes ? 'feed' and jsonb_typeof(p_opcoes->'feed')<>'boolean' then raise exception 'Escolha onde o Reel aparece.'; end if;
  if p_opcoes ? 'alt_text' and (jsonb_typeof(p_opcoes->'alt_text')<>'string' or length(p_opcoes->>'alt_text')>1000) then raise exception 'Texto alternativo inválido.'; end if;
  if p_opcoes ? 'audio_nome' and (jsonb_typeof(p_opcoes->'audio_nome')<>'string' or length(btrim(p_opcoes->>'audio_nome')) not between 1 and 100) then raise exception 'Nome de áudio inválido.'; end if;
  if p_opcoes ? 'local_id' and (jsonb_typeof(p_opcoes->'local_id')<>'string' or (p_opcoes->>'local_id') !~ '^[0-9]{1,30}$') then raise exception 'ID de localização inválido.'; end if;
  if p_opcoes ? 'colaboradores' then
    if jsonb_typeof(p_opcoes->'colaboradores')<>'array' then raise exception 'Colaboradores inválidos.'; end if;
    if jsonb_array_length(p_opcoes->'colaboradores')>3 then raise exception 'São permitidos até 3 colaboradores.'; end if;
    for j in select value from jsonb_array_elements(p_opcoes->'colaboradores') loop
      if jsonb_typeof(j)<>'string' or (j#>>'{}') !~ '^[A-Za-z0-9._]{1,30}$' then raise exception 'Nome de usuário inválido.'; end if;
    end loop;
    if (select count(distinct value) from jsonb_array_elements(p_opcoes->'colaboradores'))<>jsonb_array_length(p_opcoes->'colaboradores') then raise exception 'Colaboradores repetidos.'; end if;
  end if;
  if p_opcoes ? 'pessoas' then
    if jsonb_typeof(p_opcoes->'pessoas')<>'array' then raise exception 'Marcações inválidas.'; end if;
    if jsonb_array_length(p_opcoes->'pessoas')>20 then raise exception 'Marcações demais.'; end if;
    for j in select value from jsonb_array_elements(p_opcoes->'pessoas') loop
      if jsonb_typeof(j)<>'object' or jsonb_typeof(j->'username') is distinct from 'string' or (j->>'username') !~ '^[A-Za-z0-9._]{1,30}$' then raise exception 'Perfil inválido.'; end if;
      for n in select jsonb_object_keys(j) loop
        if n not in ('username','x','y') then raise exception 'Marcação inválida.'; end if;
      end loop;
      if p.tipo='reel' and (j ? 'x' or j ? 'y') then raise exception 'Não inclua coordenadas de marcação em Reels.';
      elsif p.tipo='imagem' or (j ? 'x' or j ? 'y') then
        if jsonb_typeof(j->'x') is distinct from 'number' or jsonb_typeof(j->'y') is distinct from 'number' then raise exception 'Posições x e y obrigatórias.'; end if;
        if (j->>'x')::numeric not between 0 and 1 or (j->>'y')::numeric not between 0 and 1 then raise exception 'Posição inválida.'; end if;
      end if;
    end loop;
  end if;
  update public.posts set meta_opcoes=p_opcoes,atualizado_em=now() where id=p_post;
  return case when anterior is distinct from caminho then anterior else null end;
end;
$$;
revoke all on function public.salvar_opcoes_meta(uuid,jsonb) from public,anon;
grant execute on function public.salvar_opcoes_meta(uuid,jsonb) to authenticated;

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
           'midias',        public.midias_do_post(p.id),
           'metaOpcoes', p.meta_opcoes
         )
    from public.posts p
    join public.clientes c on c.id = p.cliente_id
   where p.id = p_post
     and public.usuario_ve_cliente(p.cliente_id);
$function$;


CREATE OR REPLACE FUNCTION public.apagar_publicacao(p_post uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_post     record;
  v_caminhos text[];
  v_estado   text;
begin
  if not public.usuario_edita() then
    raise exception 'Você não tem permissão para apagar peça.';
  end if;

  select p.id, p.titulo_interno, p.cliente_id, p.meta_opcoes into v_post
    from public.posts p
   where p.id = p_post
     and public.usuario_ve_cliente(p.cliente_id);

  if not found then
    raise exception 'Peça não encontrada.';
  end if;

  -- Já publicado em ALGUM destino: não apaga, nem o destino que falhou.
  -- A peça é uma coisa só; apagar metade dela deixaria um post no ar sem
  -- registro nenhum deste lado.
  select a.estado::text into v_estado
    from public.post_alvos a
   where a.post_id = p_post and a.estado = 'publicado'
   limit 1;

  if found then
    raise exception
      'Esta peça já foi publicada — apagar aqui não tira o post do ar, só '
      'apaga o registro de que a agência publicou. Se o post precisa sair, '
      'apague na conta do cliente.';
  end if;

  select a.estado::text into v_estado
    from public.post_alvos a
   where a.post_id = p_post and a.estado = 'publicando'
   limit 1;

  if found then
    raise exception
      'Esta peça está publicando agora e ainda não se sabe se saiu. Espere o '
      'próximo ciclo decidir, e apague depois se não tiver ido ao ar.';
  end if;

  select array_agg(m.storage_path) into v_caminhos
    from public.post_midias m
   where m.post_id = p_post;

  if v_post.meta_opcoes ? 'capa_caminho' then
    v_caminhos := array_append(coalesce(v_caminhos, '{}'::text[]), v_post.meta_opcoes->>'capa_caminho');
  end if;

  -- O LOG MANDA AQUI. Ele e append-only desde a 0004, entao nem apagar nem
  -- soltar: se existe, a peca fica. A chave estrangeira NO ACTION barraria o
  -- delete de baixo de qualquer jeito — a diferenca e que assim a pessoa le
  -- um motivo em portugues em vez de "violates foreign key constraint".
  if exists (
    select 1 from public.publicacao_eventos e
      join public.post_alvos a on a.id = e.post_alvo_id
     where a.post_id = p_post
  ) then
    raise exception
      'Esta peça já tentou publicar, e o registro dessas tentativas não pode '
      'ser apagado — o log de publicação é permanente de propósito. Use '
      'cancelar: ela para de tentar e sai da fila, e o histórico fica.';
  end if;

  -- A IDEIA PRECISA SER SOLTA NA MAO, e isto o teste 43 me ensinou.
  --
  -- `ideias.post_id` e ON DELETE SET NULL, entao eu achei que o banco
  -- resolvia sozinho. Nao resolve: a tabela tem a restricao
  -- `ideias_uso_coerente` — `(post_id is null) = (usada_em is null)` — e o
  -- SET NULL e um UPDATE, que a restricao confere. Zerar so o `post_id`
  -- deixaria a linha com "usada em tal dia" apontando para peca nenhuma, e o
  -- delete inteiro falharia com um erro que nao fala de post nem de peca.
  --
  -- Soltar as duas colunas e o certo tambem no significado: a peca deixou de
  -- existir, entao a ideia voltou a NAO ter sido usada, e pode virar outra
  -- peca amanha.
  update public.ideias
     set post_id = null, usada_em = null
   where post_id = p_post;

  -- O cascade da 0003 leva alvos e midias.
  delete from public.posts where id = p_post;

  return jsonb_build_object(
    'titulo',   v_post.titulo_interno,
    'caminhos', coalesce(to_jsonb(v_caminhos), '[]'::jsonb)
  );
end;
$function$;
