begin;
insert into auth.sessions(id,user_id,not_after) values
 ('00000000-0000-0000-0000-000000000101','00000000-0000-0000-0000-000000000201',null),
 ('00000000-0000-0000-0000-000000000102','00000000-0000-0000-0000-000000000202',null);
insert into public.perfis values
 ('00000000-0000-0000-0000-000000000201','admin',true),
 ('00000000-0000-0000-0000-000000000202','operacao',true);
do $$
declare
  a uuid := '00000000-0000-0000-0000-000000000101';
  o uuid := '00000000-0000-0000-0000-000000000102';
  h text := repeat('a',43);
  v text := repeat('b',43);
  cipher text := 'v1.'||repeat('Z',16)||'.'||repeat('b',64);
begin
  if has_function_privilege('anon','public.drive_oauth_ler()','execute')
     or has_function_privilege('authenticated','public.drive_oauth_ler()','execute')
     or has_schema_privilege('service_role','astart_drive_private','usage')
     or not has_function_privilege('service_role','public.drive_oauth_ler()','execute')
  then raise exception 'OAuth ACL incorreta'; end if;
  begin perform public.drive_oauth_iniciar(o,h,v);
    raise exception 'Operação iniciou OAuth';
  exception when insufficient_privilege then null; end;
  perform public.drive_oauth_iniciar(a,h,v);
  if public.drive_oauth_consumir(o,h) is not null then raise exception 'Sessão cruzada'; end if;
  if public.drive_oauth_consumir(a,h) is distinct from v then raise exception 'Verificador não retornou'; end if;
  if public.drive_oauth_consumir(a,h) is not null then raise exception 'Estado reutilizado'; end if;
  perform public.drive_oauth_iniciar(a,h,v);
  update astart_drive_private.oauth_pendente set vence_em=now()-interval '1 second';
  if public.drive_oauth_consumir(a,h) is not null then raise exception 'Estado vencido aceito'; end if;
  begin perform public.drive_oauth_salvar(o,'pasta_privada_a',cipher);
    raise exception 'Operação escreveu credencial';
  exception when insufficient_privilege then null; end;
  begin perform public.drive_oauth_salvar(a,'pasta_privada_a','texto aberto');
    raise exception 'Token em texto aberto aceito';
  exception when check_violation then null; end;
  perform public.drive_oauth_salvar(a,'pasta_privada_a',cipher);
  begin perform public.drive_oauth_salvar(a,'pasta_privada_b',cipher);
    raise exception 'Pasta trocada incorretamente';
  exception when invalid_parameter_value then null; end;
  if not exists(select 1 from public.drive_oauth_ler() where raiz='pasta_privada_a' and token_cifrado=cipher)
     or (select novas_galerias from astart_drive_private.config) then
    raise exception 'Conexão ou separação da ativação incorreta';
  end if;
end $$;
rollback;
