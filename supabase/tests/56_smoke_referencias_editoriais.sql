\set ON_ERROR_STOP on
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('teste.uid', true), '')::uuid
$$;

insert into auth.users (id,email) values
  ('10000000-0000-0000-0000-000000000001','equipe@exemplo.test'),
  ('20000000-0000-0000-0000-000000000002','cliente@exemplo.test');
insert into public.perfis (user_id,nome,papel,email) values
  ('10000000-0000-0000-0000-000000000001','Operação','operacao','equipe@exemplo.test');
insert into public.clientes (id,nome,slug) values
  ('a0000000-0000-0000-0000-000000000001','Cliente A','ref-teste-a'),
  ('a0000000-0000-0000-0000-000000000002','Cliente B','ref-teste-b');
insert into public.clientes_usuarios (user_id,cliente_id,nome,email) values
  ('20000000-0000-0000-0000-000000000002','a0000000-0000-0000-0000-000000000001','Cliente A','cliente@exemplo.test');
insert into public.cartoes_editoriais (id,cliente_id,titulo,formato) values
  ('c0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000001','Cartão de teste','Estático');

-- Mesmo se outra policy, hoje ou no futuro, abrir demais o Storage.
grant select, insert, delete on storage.objects to anon;
create policy teste_storage_aberto on storage.objects for all using (true) with check (true);

do $$
begin
  if not exists (select 1 from storage.buckets where id='referencias-editoriais' and not public
    and file_size_limit=26214400 and 'application/pdf'=any(allowed_mime_types)
    and not ('text/html'=any(allowed_mime_types))) then
    raise exception 'Bucket, tamanho ou formatos incorretos';
  end if;
end $$;

set role authenticated;
set "teste.uid"='10000000-0000-0000-0000-000000000001';
do $$
declare
  prefixo text := 'a0000000-0000-0000-0000-000000000001/c0000000-0000-0000-0000-000000000001/';
  nome_ok text := 'b0000000-0000-0000-0000-000000000001_arte.pdf';
  chave text;
begin
  insert into storage.objects(bucket_id,name) values ('referencias-editoriais',prefixo||nome_ok);
  if (select count(*) from storage.objects where bucket_id='referencias-editoriais') <> 1 then
    raise exception 'Equipe não vê o anexo';
  end if;
  foreach chave in array array[
    replace(prefixo,'a0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000002')||nome_ok,
    replace(prefixo,'c0000000-0000-0000-0000-000000000001','c0000000-0000-0000-0000-000000000003')||nome_ok,
    prefixo||replace(nome_ok,'.pdf','.html')
  ] loop
    begin
      insert into storage.objects(bucket_id,name) values ('referencias-editoriais',chave);
      raise exception 'Caminho inválido foi aceito: %', chave;
    exception when insufficient_privilege then null;
    end;
  end loop;
  update storage.objects set name=prefixo||replace(nome_ok,'arte','outra') where bucket_id='referencias-editoriais';
  if found then raise exception 'Anexo foi sobrescrito'; end if;
end $$;

set "teste.uid"='20000000-0000-0000-0000-000000000002';
do $$
begin
  if exists (select 1 from storage.objects where bucket_id='referencias-editoriais') then
    raise exception 'Cliente viu os anexos internos';
  end if;
  delete from storage.objects where bucket_id='referencias-editoriais';
  if found then raise exception 'Cliente removeu anexo interno'; end if;
  begin
    insert into storage.objects(bucket_id,name) values ('referencias-editoriais',
      'a0000000-0000-0000-0000-000000000001/c0000000-0000-0000-0000-000000000001/b0000000-0000-0000-0000-000000000002_arte.pdf');
    raise exception 'Cliente anexou arquivo';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set role anon;
do $$
begin
  if exists (select 1 from storage.objects where bucket_id='referencias-editoriais') then
    raise exception 'Visitante viu os anexos internos';
  end if;
end $$;
reset role;
set role authenticated;
set "teste.uid"='10000000-0000-0000-0000-000000000001';
do $$
begin
  delete from storage.objects where bucket_id='referencias-editoriais';
  if not found then raise exception 'Equipe não conseguiu remover anexo'; end if;
end $$;
reset role;
