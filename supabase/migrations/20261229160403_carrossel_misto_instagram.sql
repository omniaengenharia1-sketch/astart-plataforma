-- Carrossel misto apenas Instagram; não altera álbum de fotos da Página.
create or replace function public.limites_de_midia(p_tipo public.tipo_post)
returns table (minimo smallint, maximo smallint, natureza text)
language sql
immutable
set search_path = public, pg_temp
as $$
  select m.minimo, m.maximo, m.natureza
    from (values
      ('imagem'::public.tipo_post,    1::smallint, 1::smallint,  'imagem'),
      -- A regra por canal abaixo restringe a Página do Facebook a fotos.
      ('carrossel'::public.tipo_post, 2::smallint, 10::smallint, 'imagem_ou_video'),
      ('reel'::public.tipo_post,      1::smallint, 1::smallint,  'video'),
      ('story'::public.tipo_post,     1::smallint, 1::smallint,  'imagem_ou_video')
    ) as m(tipo, minimo, maximo, natureza)
   where m.tipo = p_tipo;
$$;


create or replace function public.limites_de_midia_canal(p_tipo public.tipo_post,p_plataforma public.plataforma_social)
returns table (minimo smallint,maximo smallint,natureza text)
language sql immutable set search_path='' as $$
  select l.minimo,l.maximo,case when p_tipo='carrossel' and p_plataforma='facebook' then 'imagem' else l.natureza end
  from public.limites_de_midia(p_tipo) l
$$;
revoke all on function public.limites_de_midia_canal(public.tipo_post,public.plataforma_social) from public,anon;
grant execute on function public.limites_de_midia_canal(public.tipo_post,public.plataforma_social) to authenticated,service_role;
create or replace function public.carrossel_video_permitido(p_post uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.posts p where p.id=p_post and p.tipo='carrossel' and public.usuario_ve_cliente(p.cliente_id))
 and exists(select 1 from public.post_alvos a where a.post_id=p_post)
 and not exists(select 1 from public.post_alvos a left join public.contas_sociais c on c.id=a.conta_social_id where a.post_id=p_post and c.plataforma is distinct from 'instagram'::public.plataforma_social)
$$;
revoke all on function public.carrossel_video_permitido(uuid) from public,anon;
grant execute on function public.carrossel_video_permitido(uuid) to authenticated,service_role;

create or replace function public.canais_do_cliente(p_cliente uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare v jsonb;
begin
  if not public.usuario_ve_cliente(p_cliente) then
    return null;
  end if;

  select coalesce(jsonb_agg(linha order by ordem), '[]'::jsonb) into v
    from (
      select jsonb_build_object(
               'contaId',    c.id,
               'conta',      c.nome_exibicao,
               'plataforma', c.plataforma,
               'tipo',       f.tipo,
               'publicavel', p.publicavel,
               'motivo',     p.motivo,
               'minimo',     l.minimo,
               'maximo',     l.maximo,
               'natureza',   l.natureza
             ) as linha,
             -- Instagram primeiro, e dentro dele a ordem em que a agência
             -- pensa: post, carrossel, reel, story.
             (case c.plataforma when 'instagram' then 0 else 1 end) * 100
               + (case f.tipo
                    when 'imagem' then 1 when 'carrossel' then 2
                    when 'reel' then 3 else 4 end)
               + (case when p.publicavel then 0 else 50 end) as ordem
        from public.contas_sociais c
        join public.formatos_suportados f on f.plataforma = c.plataforma
        cross join lateral public.canal_publicavel(c.id, f.tipo) p
        cross join lateral public.limites_de_midia_canal(f.tipo,c.plataforma) l
       where c.cliente_id = p_cliente
    ) t;

  return v;
end;
$$;


CREATE OR REPLACE FUNCTION public.registrar_midia_post(p_post uuid, p_caminho text, p_mime text, p_largura integer DEFAULT NULL::integer, p_altura integer DEFAULT NULL::integer, p_duracao numeric DEFAULT NULL::numeric, p_bytes bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_post     public.posts%rowtype;
  v_lim      record;
  v_quantas  smallint;
  v_ordem    smallint;
  v_id       uuid;
  v_ehVideo  boolean;
  v_ehImagem boolean;
begin
  if not public.usuario_edita() then
    raise exception 'Você não tem permissão para anexar mídia.';
  end if;

  select * into v_post from public.posts p where p.id = p_post for update;
  if not found then
    raise exception 'Peça % não encontrada.', p_post;
  end if;
  if not public.usuario_ve_cliente(v_post.cliente_id) then
    raise exception 'Peça % não encontrada.', p_post;
  end if;

  if v_post.status in ('publicando', 'publicado', 'publicado_parcial') then
    raise exception
      'Esta peça está em % — a mídia não muda mais. Duplique a peça se quiser outra imagem.',
      v_post.status;
  end if;

  if public.cliente_do_caminho_midia(p_caminho) is distinct from v_post.cliente_id then
    raise exception
      'O caminho do arquivo tem de começar pelo id do cliente (%), senão ninguém consegue lê-lo.',
      v_post.cliente_id;
  end if;

  select * into v_lim from public.limites_de_midia(v_post.tipo);
  if not found then
    raise exception 'Tipo de peça % não tem regra de mídia.', v_post.tipo;
  end if;

  v_ehVideo  := p_mime like 'video/%';
  v_ehImagem := p_mime like 'image/%';

  if v_post.tipo='carrossel' and v_ehVideo and not public.carrossel_video_permitido(p_post) then
    raise exception 'Carrossel com vídeo precisa ter apenas destinos Instagram. Para Facebook, mantenha só fotos; crie outra publicação para o vídeo.';
  end if;

  if v_lim.natureza = 'imagem' and not v_ehImagem then
    raise exception 'Peça de imagem aceita foto, não %.', p_mime;
  end if;
  if v_lim.natureza = 'video' and not v_ehVideo then
    raise exception 'Reel aceita vídeo, não %.', p_mime;
  end if;
  if v_lim.natureza = 'imagem_ou_video' and not (v_ehImagem or v_ehVideo) then
    raise exception 'Esta peça aceita foto ou vídeo, não %.', p_mime;
  end if;

  -- A Meta publica imagem so em JPEG (0047). A frase e a da 0068.
  if v_ehImagem and p_mime not in ('image/jpeg', 'image/jpg') then
    raise exception
      'A Meta publica imagem só em JPEG, e este arquivo é %. '
      'A plataforma converte sozinha no envio — PNG e afins viram JPG com fundo '
      'branco. Este chegou sem passar por essa conversão: anexe pela tela da peça.',
      p_mime;
  end if;

  select count(*) into v_quantas from public.post_midias m where m.post_id = p_post;

  if v_quantas >= v_lim.maximo then
    raise exception
      'Esta peça (%) aceita no máximo % arquivo(s), e já tem %.',
      v_post.tipo, v_lim.maximo, v_quantas;
  end if;

  select coalesce(min(g.n), v_quantas)::smallint into v_ordem
    from generate_series(0, v_lim.maximo - 1) as g(n)
   where not exists (select 1 from public.post_midias m where m.post_id = p_post and m.ordem = g.n);

  insert into public.post_midias
    (post_id, ordem, storage_path, mime, largura, altura, duracao_segundos, tamanho_bytes)
  values
    (p_post, v_ordem, p_caminho, p_mime, p_largura, p_altura, p_duracao, p_bytes)
  returning id into v_id;

  return jsonb_build_object(
    'id', v_id,
    'ordem', v_ordem,
    'quantas', v_quantas + 1,
    'minimo', v_lim.minimo,
    'maximo', v_lim.maximo,
    'completa', (v_quantas + 1) >= v_lim.minimo
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.agendar_publicacao(p_post uuid, p_quando timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_post    public.posts%rowtype;
  v_lim     record;
  v_midias  int;
  v_contas  int;
  v_quando  timestamptz;
  v_ruim    record;
begin
  if not public.usuario_edita() then
    raise exception 'Você não tem permissão para agendar.';
  end if;

  select * into v_post from public.posts p where p.id = p_post for update;
  if not found or not public.usuario_ve_cliente(v_post.cliente_id) then
    raise exception 'Publicação % não encontrada.', p_post;
  end if;
  if v_post.status in ('publicando', 'publicado', 'publicado_parcial') then
    raise exception 'Esta publicação está em % — não dá para agendar de novo.', v_post.status;
  end if;

  -- O ULTIMO ponto onde ainda da para avisar. Depois disto a peca e do worker,
  -- e um erro aqui aparece de madrugada, com o cliente sem receber nada.
  select * into v_lim from public.limites_de_midia(v_post.tipo);
  select count(*) into v_midias from public.post_midias m where m.post_id = p_post;

  if v_midias < v_lim.minimo then
    raise exception
      'Falta arquivo: % pede % e tem %. Anexe antes de agendar.',
      v_post.tipo, v_lim.minimo, v_midias;
  end if;

  if v_post.tipo='carrossel' and exists(select 1 from public.post_midias where post_id=p_post and mime like 'video/%')
     and not public.carrossel_video_permitido(p_post) then
    raise exception 'Carrossel com vídeo precisa ter apenas destinos Instagram.';
  end if;
  if v_midias > v_lim.maximo then raise exception 'Quantidade de arquivos acima do máximo permitido.'; end if;

  -- Canal que nao publica, entre os alvos ja gravados. Acontece quando a conta
  -- muda de estado depois de a peca ser criada: o acesso de parceiro expira, a
  -- conta e desligada. A peca ficaria agendada e falharia sozinha.
  select a.conta_social_id, c.nome_exibicao, p.motivo into v_ruim
    from public.post_alvos a
    join public.contas_sociais c on c.id = a.conta_social_id
    cross join lateral public.canal_publicavel(a.conta_social_id, v_post.tipo) p
   where a.post_id = p_post
     and not p.publicavel
   limit 1;

  if found then
    raise exception '% em @%: %', v_post.tipo, v_ruim.nome_exibicao, v_ruim.motivo;
  end if;

  -- Sem destino, o worker marca a peca com erro e ninguem ve nada publicado.
  -- Melhor recusar agora, com o motivo.
  select count(*) into v_contas
    from public.contas_sociais c
   where c.cliente_id = v_post.cliente_id
     and c.ativo
     and c.acesso_parceiro = 'concedido'
     and public.conta_tem_identificador(c.plataforma, c.ig_user_id, c.page_id);

  if v_contas = 0 and not exists (select 1 from public.post_alvos a where a.post_id = p_post) then
    raise exception
      'Este cliente não tem conta conectada. Conecte em "onde publica", no calendário, '
      'senão nada sai no ar.';
  end if;

  v_quando := coalesce(p_quando, now());

  update public.posts
     set status        = 'agendado',
         agendado_para = v_quando,
         erro_mensagem = null,
         atualizado_em = now()
   where id = p_post;

  return jsonb_build_object(
    'id', p_post,
    'quando', v_quando,
    'agora', v_quando <= now() + interval '70 seconds'
  );
end;
$function$;
