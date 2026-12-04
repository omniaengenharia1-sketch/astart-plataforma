-- =============================================================================
-- Smoke da 0095 — renomear e reordenar as seções da galeria.
--
-- O que este arquivo cobra:
--
--   1. renomear troca o nome e devolve o antigo; aparado; recusa vazio e
--      recusa o nome de OUTRA seção da mesma galeria, sem distinguir
--      maiúsculas — mas deixa a própria seção mudar só a caixa ("festa" →
--      "Festa"), que não é repetição de ninguém;
--   2. reordenar grava 1..n na ordem da lista, e o link da cliente passa a
--      vir nessa ordem;
--   3. lista pela metade, com repetição ou com seção de OUTRA galeria é
--      recusada e NADA muda — é o que impede duas seções com a mesma ordem
--      e impede reordenar a entrega de outro cliente;
--   4. o cliente não renomeia nem reordena; anon não chega perto.
--
-- O 3 é o que justifica o arquivo.
-- =============================================================================
\set ON_ERROR_STOP on

create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('teste.uid', true), '')::uuid
$$;
create or replace function public.afirma(p_ok boolean, p_oque text)
returns void language plpgsql as $$
begin if p_ok is not true then raise exception 'FALHOU: %', p_oque; end if; end $$;

insert into auth.users (id, email) values
  ('10000000-0000-0000-0000-000000000002', 'layana@astartstudio.com.br'),
  ('20000000-0000-0000-0000-00000000000a', 'bruna@clientea.com.br');
insert into public.perfis (user_id, nome, papel, email) values
  ('10000000-0000-0000-0000-000000000002','Layana','operacao','layana@astartstudio.com.br');
insert into public.clientes (id, nome, slug) values
  ('a0000000-0000-0000-0000-00000000000a','Padaria Aurora','aurora'),
  ('b0000000-0000-0000-0000-00000000000b','Outro Cliente','outro');
insert into public.clientes_usuarios (user_id, cliente_id, nome, email) values
  ('20000000-0000-0000-0000-00000000000a','a0000000-0000-0000-0000-00000000000a',
   'Bruna','bruna@clientea.com.br');
insert into public.cliente_servicos (cliente_id, servico_id, formato, valor_centavos, parcelas, inicio)
select c.id, s.id, 'pontual', 240000, 1, current_date
  from public.servicos s, public.clientes c
 where s.chave = 'audiovisual';
insert into public.sessoes_captacao (id, cliente_id, titulo, data, status) values
  ('5e550000-0000-0000-0000-00000000000a','a0000000-0000-0000-0000-00000000000a',
   'Aniversário da Helena', current_date, 'realizada'),
  ('5e550000-0000-0000-0000-00000000000b','b0000000-0000-0000-0000-00000000000b',
   'Outra captação', current_date, 'realizada');

set role authenticated;
set "teste.uid" = '10000000-0000-0000-0000-000000000002';

create temp table ids (chave text primary key, id uuid);
create temp table valores (chave text primary key, valor text);

do $$
declare
  v_gal    uuid;
  v_outra  uuid;
  v_festa  uuid;
  v_buffet uuid;
  v_deco   uuid;
  v_alheia uuid;
  v_r      jsonb;
  ok       boolean;
  n        integer;
begin
  v_gal   := public.criar_galeria('5e550000-0000-0000-0000-00000000000a', 'Aniversário da Helena', null);
  v_outra := public.criar_galeria('5e550000-0000-0000-0000-00000000000b', 'Outra entrega', null);
  v_festa  := (public.criar_secao_galeria(v_gal, 'festa')->>'id')::uuid;
  v_buffet := (public.criar_secao_galeria(v_gal, 'Buffet')->>'id')::uuid;
  v_deco   := (public.criar_secao_galeria(v_gal, 'Decoracao')->>'id')::uuid;
  v_alheia := (public.criar_secao_galeria(v_outra, 'Alheia')->>'id')::uuid;

  -- 1. RENOMEAR ------------------------------------------------------------
  v_r := public.renomear_secao_galeria(v_deco, '  Decoração ');
  perform public.afirma(v_r->>'nome' = 'Decoração', 'o nome novo nao saiu aparado');
  perform public.afirma(v_r->>'nomeAntigo' = 'Decoracao', 'a funcao nao devolveu o nome antigo');
  perform public.afirma(
    (select nome from public.galeria_secoes where id = v_deco) = 'Decoração',
    'o nome nao mudou no banco');

  -- so a caixa, na propria secao: nao e repeticao de ninguem
  v_r := public.renomear_secao_galeria(v_festa, 'Festa');
  perform public.afirma((select nome from public.galeria_secoes where id = v_festa) = 'Festa',
    '"festa" -> "Festa" na propria secao foi recusado');

  ok := false;
  begin
    perform public.renomear_secao_galeria(v_festa, 'buffet');
  exception when others then ok := position('Já existe' in sqlerrm) > 0;
  end;
  perform public.afirma(ok, 'renomear para o nome de OUTRA secao passou');
  perform public.afirma((select nome from public.galeria_secoes where id = v_festa) = 'Festa',
    'o nome mudou mesmo com a recusa');

  ok := false;
  begin
    perform public.renomear_secao_galeria(v_festa, '  ');
  exception when others then ok := position('Dê um nome' in sqlerrm) > 0;
  end;
  perform public.afirma(ok, 'renomear para vazio passou');

  ok := false;
  begin
    perform public.renomear_secao_galeria(gen_random_uuid(), 'X');
  exception when others then ok := position('não existe mais' in sqlerrm) > 0;
  end;
  perform public.afirma(ok, 'renomear secao inexistente passou calado');

  -- 2. REORDENAR -----------------------------------------------------------
  n := public.reordenar_secoes_galeria(v_gal, array[v_deco, v_festa, v_buffet]);
  perform public.afirma(n = 3, format('reordenar devolveu %s, esperava 3', n));
  perform public.afirma(
    (select array_agg(nome order by ordem) from public.galeria_secoes where galeria_id = v_gal)
      = array['Decoração', 'Festa', 'Buffet'],
    'a ordem gravada nao e a da lista');
  perform public.afirma(
    (select array_agg(ordem order by ordem) from public.galeria_secoes where galeria_id = v_gal)
      = array[1, 2, 3],
    'a ordem nao ficou 1, 2, 3');

  -- 3. LISTA ERRADA RECUSA E NADA MUDA ------------------------------------
  ok := false;
  begin
    perform public.reordenar_secoes_galeria(v_gal, array[v_festa, v_buffet]);
  exception when others then ok := position('todas as seções' in sqlerrm) > 0;
  end;
  perform public.afirma(ok, 'lista pela metade foi aceita');

  ok := false;
  begin
    perform public.reordenar_secoes_galeria(v_gal, array[v_festa, v_festa, v_buffet]);
  exception when others then ok := position('todas as seções' in sqlerrm) > 0;
  end;
  perform public.afirma(ok, 'lista com repeticao foi aceita');

  ok := false;
  begin
    perform public.reordenar_secoes_galeria(v_gal, array[v_festa, v_buffet, v_alheia]);
  exception when others then ok := position('todas as seções' in sqlerrm) > 0;
  end;
  perform public.afirma(ok, 'secao de OUTRA galeria entrou na lista');

  perform public.afirma(
    (select array_agg(nome order by ordem) from public.galeria_secoes where galeria_id = v_gal)
      = array['Decoração', 'Festa', 'Buffet'],
    'uma recusa mudou a ordem');
  perform public.afirma(
    (select ordem from public.galeria_secoes where id = v_alheia) = 1,
    'a secao da outra galeria mudou de ordem');

  insert into ids values ('gal', v_gal), ('festa', v_festa), ('buffet', v_buffet), ('deco', v_deco);
  insert into valores select 'tok', token from public.criar_link_galeria(v_gal);
end $$;

-- o link da cliente vem na ordem nova
reset role;
do $$
declare
  v_r jsonb := public.galeria_por_token((select valor from valores where chave = 'tok'));
begin
  perform public.afirma(
    v_r->'secoes'->0->>'nome' = 'Decoração'
    and v_r->'secoes'->1->>'nome' = 'Festa'
    and v_r->'secoes'->2->>'nome' = 'Buffet',
    'o link nao trouxe as secoes na ordem reordenada');
end $$;

-- 4. O CLIENTE NAO RENOMEIA NEM REORDENA ------------------------------------
set role authenticated;
set "teste.uid" = '20000000-0000-0000-0000-00000000000a';
do $$
declare
  ok boolean;
begin
  ok := false;
  begin
    perform public.renomear_secao_galeria((select id from ids where chave = 'festa'), 'Festão');
  exception when others then ok := position('não renomeia' in sqlerrm) > 0;
  end;
  perform public.afirma(ok, 'o CLIENTE renomeou uma secao');

  ok := false;
  begin
    perform public.reordenar_secoes_galeria((select id from ids where chave = 'gal'),
      array[(select id from ids where chave = 'festa'), (select id from ids where chave = 'buffet'),
            (select id from ids where chave = 'deco')]);
  exception when others then ok := position('não reordena' in sqlerrm) > 0;
  end;
  perform public.afirma(ok, 'o CLIENTE reordenou as secoes');
end $$;

reset role;
do $$ begin
  perform public.afirma(
    not has_function_privilege('anon','public.renomear_secao_galeria(uuid, text)','execute'),
    'anon chama renomear_secao_galeria');
  perform public.afirma(
    not has_function_privilege('anon','public.reordenar_secoes_galeria(uuid, uuid[])','execute'),
    'anon chama reordenar_secoes_galeria');
end $$;

select 'ok 57_smoke_renomear_e_reordenar_secoes' as resultado;
