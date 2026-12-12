-- Only after drive-galeria-fixture.sql and drive-galeria-piloto.sql in a disposable DB.
begin;
insert into public.perfis values ('00000000-0000-0000-0000-000000000101','operacao',true),
  ('00000000-0000-0000-0000-000000000102','leitura',true);
insert into auth.sessions values
  ('00000000-0000-0000-0000-000000000201','00000000-0000-0000-0000-000000000101',null),
  ('00000000-0000-0000-0000-000000000202','00000000-0000-0000-0000-000000000102',null),
  ('00000000-0000-0000-0000-000000000203','00000000-0000-0000-0000-000000000103',null),
  ('00000000-0000-0000-0000-000000000204','00000000-0000-0000-0000-000000000104',null),
  ('00000000-0000-0000-0000-000000000205','00000000-0000-0000-0000-000000000101',now()-interval '1s');
insert into public.clientes_usuarios values
  ('00000000-0000-0000-0000-000000000103','00000000-0000-0000-0000-000000000301',true),
  ('00000000-0000-0000-0000-000000000104','00000000-0000-0000-0000-000000000302',true);

do $$
declare
  g1 constant uuid := '00000000-0000-0000-0000-000000000001';
  g2 constant uuid := '00000000-0000-0000-0000-000000000002';
  g3 constant uuid := '00000000-0000-0000-0000-000000000003';
  g4 constant uuid := '00000000-0000-0000-0000-000000000004';
  g5 constant uuid := '00000000-0000-0000-0000-000000000005';
  editor constant uuid := '00000000-0000-0000-0000-000000000201';
  leitor constant uuid := '00000000-0000-0000-0000-000000000202';
  cliente constant uuid := '00000000-0000-0000-0000-000000000203';
  outro constant uuid := '00000000-0000-0000-0000-000000000204';
  expirada constant uuid := '00000000-0000-0000-0000-000000000205';
  captura constant uuid := '00000000-0000-0000-0000-000000000401';
  item constant uuid := '00000000-0000-0000-0000-000000000501';
  item2 constant uuid := '00000000-0000-0000-0000-000000000502';
  link constant uuid := '00000000-0000-0000-0000-000000000601';
  link2 constant uuid := '00000000-0000-0000-0000-000000000602';
  pasta constant text := 'Drive_folder_123';
  arquivo constant text := 'Drive_file_123';
begin
  if exists(select 1 from astart_drive_private.config where novas_galerias) then raise exception 'starts enabled'; end if;
  insert into public.galerias(id,sessao_id,provedor) values (g2,captura,'storage');
  update astart_drive_private.config set novas_galerias = true;
  insert into public.galerias(id,sessao_id,provedor) values (g3,captura,'storage'),(g4,captura,'storage'),(g5,captura,'externo');
  if exists(select 1 from astart_drive_private.galerias where galeria_id in (g1,g2,g5)) then
    raise exception 'existing galleries, disabled window or external provider touched';
  end if;
  if (select count(*) from public.drive_galeria_destino(g3,editor)) <> 1
     or exists(select 1 from public.drive_galeria_destino(g3,leitor))
     or exists(select 1 from public.drive_galeria_destino(g3,expirada)) then
    raise exception 'wrong write eligibility';
  end if;
  if public.drive_galeria_vincular_pasta(g3,editor,pasta) <> pasta
     or public.drive_galeria_vincular_pasta(g3,editor,'Other_folder_123') <> pasta then raise exception 'non-idempotent folder binding'; end if;
  if public.drive_galeria_confirmar_item(g3,editor,item,pasta,arquivo,'foto.jpg','image/jpeg',1024,g3::text||'/thumb.jpg',800,600) <> item
     or public.drive_galeria_confirmar_item(g3,editor,item,pasta,arquivo,'foto.jpg','image/jpeg',1024,g3::text||'/thumb.jpg',800,600) <> item then
    raise exception 'item confirm not idempotent';
  end if;
  begin
    perform public.drive_galeria_confirmar_item(g3,editor,item2,pasta,arquivo,'foto2.jpg','image/jpeg',1024,g3::text||'/thumb2.jpg');
    raise exception 'same Google file attached twice';
  exception when unique_violation then null;
  end;
  if (select count(*) from public.galeria_itens where galeria_id = g3) <> 1
     or (select capa_item_id from public.galerias where id = g3) is distinct from item
     or (select qtd_fotos from public.sessoes_captacao where id = captura) <> 1
     or (select caminho from public.galeria_itens where id = item) <> g3::text||'/drive/'||item::text then
    raise exception 'item, count, cover or virtual path not aligned';
  end if;

  insert into public.links_galeria(id,galeria_id,token_hash) values
    (link,g3,encode(extensions.digest('valid-test-token-here','sha256'),'hex')),
    (link2,g4,encode(extensions.digest('other-test-token-here','sha256'),'hex'));
  if public.drive_galeria_autorizar_link('valid-test-token-here',g3,item,true) is distinct from link
     or public.drive_galeria_autorizar_link('other-test-token-here',g3,item,false) is not null
     or public.drive_galeria_autorizar_link('forged-test-token-here',g3,item,false) is not null then
    raise exception 'ticket issuance does not scope the bearer token';
  end if;
  if (select arquivo_id from public.drive_galeria_original_por_link(g3,item,link,true)) is distinct from arquivo
     or exists(select 1 from public.drive_galeria_original_por_link(g3,item,link2,false))
     or exists(select 1 from public.drive_galeria_original_por_link(g4,item,link,false))
     or exists(select 1 from public.drive_galeria_original_por_link(g3,item,link,null)) then raise exception 'link scoping incorrect'; end if;
  if not exists(select 1 from public.drive_galeria_original_por_sessao(g3,item,cliente,true))
     or not exists(select 1 from public.drive_galeria_original_por_sessao(g3,item,leitor,true))
     or exists(select 1 from public.drive_galeria_original_por_sessao(g3,item,outro,false))
     or exists(select 1 from public.drive_galeria_original_por_sessao(g3,item,expirada,false)) then raise exception 'session scoping incorrect'; end if;

  update public.galerias set permite_download = false where id = g3;
  if not exists(select 1 from public.drive_galeria_original_por_link(g3,item,link,false))
     or exists(select 1 from public.drive_galeria_original_por_link(g3,item,link,true))
     or exists(select 1 from public.drive_galeria_original_por_sessao(g3,item,cliente,true)) then raise exception 'download policy ignored'; end if;
  update public.links_galeria set revogado_em = now() where id = link;
  if exists(select 1 from public.drive_galeria_original_por_link(g3,item,link,false)) then raise exception 'revocation ineffective'; end if;
  update public.links_galeria set revogado_em = null where id = link;
  update public.galerias set arquivada_em = now() where id = g3;
  if exists(select 1 from public.drive_galeria_original_por_link(g3,item,link,false))
     or exists(select 1 from public.drive_galeria_original_por_sessao(g3,item,cliente,false)) then raise exception 'archiving ineffective'; end if;
  update public.galerias set arquivada_em = null where id = g3;
  delete from auth.sessions where id = cliente;
  if exists(select 1 from public.drive_galeria_original_por_sessao(g3,item,cliente,false)) then raise exception 'removed session still resolves'; end if;

  if has_schema_privilege('authenticated','astart_drive_private','usage')
     or has_schema_privilege('anon','astart_drive_private','usage')
     or has_function_privilege('authenticated','public.drive_galeria_original_por_sessao(uuid,uuid,uuid,boolean)','execute')
     or has_function_privilege('anon','public.drive_galeria_original_por_link(uuid,uuid,uuid,boolean)','execute')
     or not has_function_privilege('service_role','public.drive_galeria_original_por_link(uuid,uuid,uuid,boolean)','execute') then
    raise exception 'privilege regression';
  end if;
end
$$;
rollback;
