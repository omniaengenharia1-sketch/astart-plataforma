\set ON_ERROR_STOP on
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('teste.uid', true), '')::uuid
$$;
insert into auth.users (id,email) values ('10000000-0000-0000-0000-000000000001','admin@example.test'),('10000000-0000-0000-0000-000000000002','leitura@example.test');
insert into public.perfis(user_id,nome,papel,ativo,email) values
  ('10000000-0000-0000-0000-000000000001','Direção','admin',true,'admin@example.test'),
  ('10000000-0000-0000-0000-000000000002','Leitura','leitura',true,'leitura@example.test');
insert into public.clientes(id,nome,slug,fuso_horario) values
  ('20000000-0000-0000-0000-000000000001','Cliente teste','assistido-teste','America/Sao_Paulo'),
  ('20000000-0000-0000-0000-000000000002','Outro cliente','outro-teste','America/Sao_Paulo');
insert into public.cliente_servicos(cliente_id,servico_id,formato,valor_centavos,dia_vencimento,inicio)
  select c.id,s.id,'recorrente',100000,10,current_date from public.clientes c,public.servicos s where s.nome='Gestão Digital' and c.slug in ('assistido-teste','outro-teste');
insert into public.contas_sociais(id,cliente_id,plataforma,ig_user_id,nome_exibicao,ativo,acesso_parceiro)
values ('40000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','instagram','999000','conta-teste',true,'concedido'),
 ('40000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002','instagram','999001','outra-conta',true,'concedido');
do $$
declare p uuid; t uuid; q timestamp := (now() at time zone 'America/Sao_Paulo')+interval '1 day'; v timestamptz; ok boolean;
begin
  perform set_config('teste.uid','10000000-0000-0000-0000-000000000002',true);
  begin
    perform public.criar_publicacao_assistida('20000000-0000-0000-0000-000000000001','Não permitido','story','','','40000000-0000-0000-0000-000000000001','https://example.test','','','','','');
    raise exception 'leitura criou';
  exception when others then if position('Sem permissão' in sqlerrm)=0 then raise; end if; end;

  perform set_config('teste.uid','10000000-0000-0000-0000-000000000001',true);
  begin
    perform public.criar_publicacao_assistida('20000000-0000-0000-0000-000000000001','Conta errada','story','','','40000000-0000-0000-0000-000000000002','https://example.test','','','','','');
    raise exception 'aceitou conta alheia';
  exception when others then if position('Escolha uma conta' in sqlerrm)=0 then raise; end if; end;
  p:=public.criar_publicacao_assistida('20000000-0000-0000-0000-000000000001','Story com link','story','legenda','#tag','40000000-0000-0000-0000-000000000001','https://example.test','Leia','@perfil','A ou B','SP','faixa');
  if exists(select 1 from public.post_alvos where post_id=p) then raise exception 'criou destino automático'; end if;
  begin
    perform public.programar_publicacao_assistida(p,q,'Story','legenda','#tag');
    raise exception 'agendou sem mídia';
  exception when others then if position('Anexe os arquivos' in sqlerrm)=0 then raise; end if; end;
  insert into public.post_midias(post_id,ordem,storage_path,mime) values(p,0,'teste/story.jpg','image/jpeg');
  begin
    update public.posts set status='agendado',agendado_para=now() where id=p;
    raise exception 'worker poderia publicar';
  exception when others then if position('não pode ser enviada automaticamente' in sqlerrm)=0 then raise; end if; end;
  begin
    insert into public.post_alvos(post_id,conta_social_id,estado) values(p,'40000000-0000-0000-0000-000000000001','pendente');
    raise exception 'recebeu destino automático';
  exception when others then if position('não recebe destino automático' in sqlerrm)=0 then raise; end if; end;
  v:=public.programar_publicacao_assistida(p,q,'Story','legenda','#tag');
  if v is distinct from (q at time zone 'America/Sao_Paulo') then raise exception 'fuso errado'; end if;
  select tarefa_id into t from public.publicacoes_assistidas where post_id=p;
  if (select count(*) from public.tarefa_avisos where tarefa_id=t and tentar_em=v and enviado_em is null)<>1 then raise exception 'lembrete ausente'; end if;
  perform public.programar_publicacao_assistida(p,q,'Story','legenda','#tag');
  if (select count(*) from public.tarefa_avisos where tarefa_id=t)<>1 then raise exception 'lembrete duplicado'; end if;
  if (select status from public.posts where id=p)<>'rascunho' then raise exception 'entrou na fila automática'; end if;
  perform public.encerrar_publicacao_assistida(p,true);
  if not exists(select 1 from public.publicacoes_assistidas where post_id=p and estado='concluida' and concluido_em is not null) then raise exception 'não concluiu'; end if;
  if not exists(select 1 from public.tarefa_avisos where tarefa_id=t and desistiu_em is not null) then raise exception 'lembrete não cancelado'; end if;
  if (select status from public.posts where id=p)<>'rascunho' then raise exception 'fingiu publicação da Meta'; end if;
  if has_table_privilege('anon','public.publicacoes_assistidas','SELECT') or has_table_privilege('authenticated','public.publicacoes_assistidas','UPDATE') then raise exception 'permissão excessiva'; end if;
end $$;
