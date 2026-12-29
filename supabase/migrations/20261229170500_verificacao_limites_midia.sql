-- A API de consulta da Management API em modo read_only usa este papel.
-- A funcao apenas devolve limites constantes de formato; nao le dados de
-- clientes e nao escreve. O papel ja pode consultar formatos_suportados e
-- executar limites_de_midia. Nao conceder permissao a anon nem PUBLIC.
-- O papel interno nao existe no Postgres descartavel de testes.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_read_only_user') then
    grant execute on function public.limites_de_midia_canal(public.tipo_post, public.plataforma_social) to supabase_read_only_user;
    if not has_function_privilege('supabase_read_only_user', 'public.limites_de_midia_canal(public.tipo_post,public.plataforma_social)', 'EXECUTE') then
      raise exception 'Papel interno de leitura nao consegue executar a regra de formato';
    end if;
  end if;
  if has_function_privilege('anon', 'public.limites_de_midia_canal(public.tipo_post,public.plataforma_social)', 'EXECUTE') then
    raise exception 'A regra de formato nao deve ser exposta ao papel anon';
  end if;
end
$$;
