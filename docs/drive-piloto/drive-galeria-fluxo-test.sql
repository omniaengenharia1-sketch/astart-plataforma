begin;
do $$
declare
  cap constant uuid := '00000000-0000-0000-0000-000000000401';
  g constant uuid := '00000000-0000-0000-0000-000000000071';
  sess constant uuid := '00000000-0000-0000-0000-000000000072';
  usr constant uuid := '00000000-0000-0000-0000-000000000073';
  item constant uuid := '00000000-0000-0000-0000-000000000074';
  link constant uuid := '00000000-0000-0000-0000-000000000075';
  token constant text := 'link-sintetico-para-teste';
  pasta constant text := 'Pasta_sintetica_abc';
  arquivo constant text := 'Original_sintetico_abc';
  mini constant text := g||'/mini/'||item||'.webp';
  previa constant text := g||'/previa/'||item||'.webp';
begin
  if has_function_privilege('authenticated','public.drive_galeria_concluir_envio(uuid,uuid,uuid,text,text,bigint,integer,integer)','execute')
    or has_function_privilege('anon','public.drive_galeria_link_bilhete(uuid,text)','execute') then
    raise exception 'função privada acessível ao navegador';
  end if;
  update astart_drive_private.config set novas_galerias=true;
  insert into public.galerias(id,sessao_id,provedor) values(g,cap,'storage');
  insert into public.perfis values(usr,'operacao',true);
  insert into auth.sessions values(sess,usr,null);
  perform public.drive_galeria_vincular_pasta(g,sess,pasta);
  begin
    perform public.drive_galeria_registrar_envio(g,sess,item,arquivo,pasta,mini,mini);
    raise exception 'derivada reaproveitada sem path autorizado';
  exception when insufficient_privilege then null;
  end;
  perform public.drive_galeria_registrar_envio(g,sess,item,arquivo,pasta,mini,previa);
  if exists(select from public.galeria_itens where id=item) then raise exception 'envio pendente visível'; end if;
  if public.drive_galeria_concluir_envio(g,sess,item,'retrato.jpg','image/jpeg',90123,3000,4500) is distinct from item then
    raise exception 'o envio não devolveu o item criado';
  end if;
  if not exists(select from public.galeria_itens where id=item and poster_caminho=previa
        and miniatura_caminho=mini and caminho=(g||'/drive/'||item)) then
    raise exception 'item ou derivadas não confirmados';
  end if;
  insert into public.links_galeria values(link,g,null,encode(extensions.digest(token,'sha256'),'hex'));
  if public.drive_galeria_link_bilhete(g,token) is distinct from link
    or not exists(select from public.drive_galeria_itens_sessao(g,sess) where item_id=item)
    or public.drive_galeria_link_bilhete(g,'token-errado-123456') is not null then
    raise exception 'emissão de download não respeitou a autorização';
  end if;
  update public.galerias set permite_download=false where id=g;
  if public.drive_galeria_link_bilhete(g,token) is not null
    or exists(select from public.drive_galeria_original_por_link(g,item,link,true)) then
    raise exception 'download desligado ainda autoriza o original';
  end if;
  delete from public.galeria_itens where id=item;
  if not exists(select from astart_drive_private.envios where item_id=item and retirado_em is not null)
    or exists(select from public.drive_galeria_original_por_link(g,item,link,false)) then
    raise exception 'a retirada não preservou o recibo privado ou continua servindo o item';
  end if;
end
$$;
rollback;
