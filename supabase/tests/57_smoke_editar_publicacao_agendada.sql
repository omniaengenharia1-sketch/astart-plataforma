\set ON_ERROR_STOP on

create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('teste.uid', true), '')::uuid
$$;
insert into auth.users (id, email) values
  ('10000000-0000-0000-0000-000000000001', 'admin@example.test'),
  ('10000000-0000-0000-0000-000000000002', 'leitura@example.test');
insert into public.perfis (user_id, nome, papel, ativo, email) values
  ('10000000-0000-0000-0000-000000000001','Direção','admin',true,'admin@example.test'),
  ('10000000-0000-0000-0000-000000000002','Leitura','leitura',true,'leitura@example.test');
insert into public.clientes (id,nome,slug,fuso_horario) values
  ('20000000-0000-0000-0000-000000000001','Cliente teste','cliente-teste','America/Sao_Paulo');
insert into public.posts (id,cliente_id,titulo_interno,tipo,status,agendado_para,legenda)
values ('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001',
        'Original','imagem','agendado',now() + interval '2 day','Legenda original');
insert into public.post_midias (post_id,ordem,storage_path,mime)
values ('30000000-0000-0000-0000-000000000001',0,'teste/arquivo.jpg','image/jpeg');
insert into public.contas_sociais (id,cliente_id,plataforma,ig_user_id,nome_exibicao,ativo)
values ('40000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001',
        'instagram','999000','conta-teste',true);
insert into public.post_alvos (post_id,conta_social_id,estado)
values ('30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','pendente');

do $$
declare
  post_id_teste constant uuid := '30000000-0000-0000-0000-000000000001';
  v_original timestamptz;
  v_quando_local timestamp := (now() at time zone 'America/Sao_Paulo') + interval '4 days';
  v_ret timestamptz;
begin
  if has_function_privilege('anon','public.editar_publicacao_agendada(uuid,text,text,text,boolean,timestamp without time zone)','EXECUTE') then
    raise exception 'anon não pode executar';
  end if;

  perform set_config('teste.uid','10000000-0000-0000-0000-000000000002',true);
  begin
    perform public.editar_publicacao_agendada(post_id_teste,'Não salva','Não salva','',false);
    raise exception 'usuário de leitura editou';
  exception when others then
    if position('não tem permissão' in sqlerrm) = 0 then raise; end if;
  end;

  perform set_config('teste.uid','10000000-0000-0000-0000-000000000001',true);
  select agendado_para into v_original from public.posts where id=post_id_teste;
  v_ret := public.editar_publicacao_agendada(post_id_teste,'Nome revisado','Nova legenda','#nova',true);
  if v_ret is distinct from v_original then raise exception 'mudou horário sem pedido'; end if;
  if not exists (
    select 1 from public.posts p where p.id=post_id_teste and p.status='agendado'
      and p.titulo_interno='Nome revisado' and p.legenda='Nova legenda'
      and p.hashtags='#nova' and p.hashtags_no_comentario
  ) then raise exception 'texto ou status não persistiu'; end if;

  begin
    perform public.editar_publicacao_agendada(post_id_teste,'Não salva','Não salva','',false,'2000-01-01');
    raise exception 'aceitou data passada';
  exception when others then
    if position('data e hora futuras' in sqlerrm) = 0 then raise; end if;
  end;
  if (select legenda from public.posts where id=post_id_teste) is distinct from 'Nova legenda' then
    raise exception 'gravou parte da edição recusada';
  end if;

  v_ret := public.editar_publicacao_agendada(post_id_teste,'Nome revisado','Nova legenda','',false,v_quando_local);
  if v_ret is distinct from (v_quando_local at time zone 'America/Sao_Paulo') then
    raise exception 'converteu o fuso errado';
  end if;
  if (select count(*) from public.post_midias where post_id=post_id_teste) <> 1
     or (select count(*) from public.post_alvos where post_id=post_id_teste and estado='pendente') <> 1 then
    raise exception 'mudou anexos ou destinos';
  end if;

  update public.posts set status='publicando' where id=post_id_teste;
  begin
    perform public.editar_publicacao_agendada(post_id_teste,'Não salva','Não salva','',false);
    raise exception 'editou postagem em envio';
  exception when others then
    if position('não está mais programada' in sqlerrm) = 0 then raise; end if;
  end;
end;
$$;
