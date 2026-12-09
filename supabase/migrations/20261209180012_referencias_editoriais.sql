-- Referências internas do planejamento; não entram no portal ou na fila da Meta.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('referencias-editoriais', 'referencias-editoriais', false, 26214400,
  array['image/jpeg','image/png','image/webp','image/gif','application/pdf','video/mp4','video/quicktime']);

-- Mesmo que exista uma política permissiva genérica de Storage, este bucket
-- continua protegido. A consulta do cartão respeita o próprio RLS.
create policy referencias_editoriais_escopo on storage.objects
  as restrictive for all to authenticated
  using (
    bucket_id <> 'referencias-editoriais' or (
      (select public.usuario_edita())
      and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}_[a-zA-Z0-9._() -]{1,100}[.](jpg|jpeg|png|webp|gif|pdf|mp4|mov)$'
      and exists (
        select 1 from public.cartoes_editoriais c
        where c.id = case
          when split_part(name,'/',2) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
          then split_part(name,'/',2)::uuid end
          and c.cliente_id::text = split_part(name,'/',1)
      )
    )
  );

create policy referencias_editoriais_sem_anon on storage.objects
  as restrictive for all to anon using (bucket_id <> 'referencias-editoriais');

create policy referencias_editoriais_sem_update on storage.objects
  as restrictive for update to authenticated
  using (bucket_id <> 'referencias-editoriais')
  with check (bucket_id <> 'referencias-editoriais');

create policy referencias_editoriais_le on storage.objects
  for select to authenticated using (bucket_id = 'referencias-editoriais');
create policy referencias_editoriais_insere on storage.objects
  for insert to authenticated with check (bucket_id = 'referencias-editoriais');
create policy referencias_editoriais_remove on storage.objects
  for delete to authenticated using (bucket_id = 'referencias-editoriais');
