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
        'Original','reel','agendado',now() + interval '2 day','Legenda original');
insert into public.post_midias (post_id,ordem,storage_path,mime,duracao_segundos)
values ('30000000-0000-0000-0000-000000000001',0,'teste/arquivo.mp4','video/mp4',30);
insert into public.contas_sociais (id,cliente_id,plataforma,ig_user_id,nome_exibicao,ativo)
values ('40000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001',
        'instagram','999000','conta-teste',true);
insert into public.post_alvos (post_id,conta_social_id,estado)
values ('30000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','pendente');


do $$
declare p uuid := '30000000-0000-0000-0000-000000000001';
begin
  if has_function_privilege('anon','public.salvar_opcoes_meta(uuid,jsonb)','EXECUTE') then raise exception 'anon pode salvar'; end if;
  perform set_config('teste.uid','10000000-0000-0000-0000-000000000002',true);
  begin
    perform public.salvar_opcoes_meta(p,'{"feed":false}');
    raise exception 'leitura editou';
  exception when others then
    if position('Sem permissão' in sqlerrm)=0 then raise; end if;
  end;
  perform set_config('teste.uid','10000000-0000-0000-0000-000000000001',true);
  perform public.salvar_opcoes_meta(p,'{"quadro_ms":1000,"feed":false,"colaboradores":["perfil.teste"]}');
  if public.publicacao(p)->'metaOpcoes'->>'quadro_ms' is distinct from '1000' then raise exception 'quadro não persistiu'; end if;
  begin
    perform public.salvar_opcoes_meta(p,'{"capa_caminho":"outro/cliente.jpg"}');
    raise exception 'capa de terceiro aceita';
  exception when others then
    if position('JPEG válida' in sqlerrm)=0 then raise; end if;
  end;
  begin
    perform public.salvar_opcoes_meta(p,'{"quadro_ms":30000}');
    raise exception 'quadro fora do vídeo aceito';
  exception when others then
    if position('dentro do vídeo' in sqlerrm)=0 then raise; end if;
  end;
  if (select count(*) from post_midias where post_id=p)<>1 then raise exception 'alterou os arquivos de vídeo'; end if;
  update public.posts set status='publicando' where id=p;
  begin
    perform public.salvar_opcoes_meta(p,'{"feed":true}');
    raise exception 'editou durante publicação';
  exception when others then
    if position('processamento' in sqlerrm)=0 then raise; end if;
  end;
end $$;
