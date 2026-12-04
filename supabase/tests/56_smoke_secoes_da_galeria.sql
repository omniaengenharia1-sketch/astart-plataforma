-- =============================================================================
-- Smoke da 0094 — a galeria se divide em seções.
--
-- A dona: "queria que eu pudesse separar: festa, buffet, decoração. No
-- Pixieset dá."
--
-- O que este arquivo cobra, e por quê:
--
--   1. criar seção dá nome, ordem e id — e recusa nome vazio e nome repetido,
--      inclusive "Buffet" e "buffet", que para quem lê são a mesma coisa;
--   2. a foto nasce na seção escolhida no envio, e muda de seção depois, em
--      lote, inclusive para "sem seção";
--   3. uma foto NÃO entra na seção de OUTRA galeria. A função recusa com
--      recado; e se alguém passar por fora da função, o BANCO recusa pela
--      chave composta. É o que separa promessa de garantia;
--   4. o link do cliente traz as seções na ordem e a seção de cada foto —
--      sem isso a página do cliente não tem como agrupar;
--   5. apagar uma seção SOLTA as fotos e não apaga nenhuma. A dona pediu
--      separar, não um jeito novo de perder foto;
--   6. o cliente vê as seções da galeria dele e não cria, não move, não
--      apaga. Anon não chega perto.
--
-- O 3 e o 5 são os que justificam o arquivo.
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

-- Guardo ids entre os blocos numa tabela temporária: `do $$` não devolve nada.
-- Criada DEPOIS do `set role`, para a dona dela ser quem escreve nela.
create temp table ids (chave text primary key, id uuid);
create temp table valores (chave text primary key, valor text);

do $$
declare
  v_gal    uuid;
  v_outra  uuid;
  v_festa  uuid;
  v_buffet uuid;
  v_alheia uuid;
  v_a      uuid;
  v_b      uuid;
  v_c      uuid;
  v_r      jsonb;
  ok       boolean;
  n        integer;
  raiz     text := 'a0000000-0000-0000-0000-00000000000a/';
begin
  v_gal   := public.criar_galeria('5e550000-0000-0000-0000-00000000000a',
               'Aniversário da Helena', 'Marque as preferidas.');
  v_outra := public.criar_galeria('5e550000-0000-0000-0000-00000000000b',
               'Outra entrega', null);

  -- 1. CRIAR: nome, ordem, recusas -----------------------------------------
  v_r := public.criar_secao_galeria(v_gal, '  Festa ');
  v_festa := (v_r->>'id')::uuid;
  perform public.afirma(v_r->>'nome' = 'Festa', 'o nome nao saiu aparado');
  perform public.afirma((v_r->>'ordem')::int = 1, 'a primeira secao nao e a de ordem 1');

  v_r := public.criar_secao_galeria(v_gal, 'Buffet');
  v_buffet := (v_r->>'id')::uuid;
  perform public.afirma((v_r->>'ordem')::int = 2, 'a segunda secao nao e a de ordem 2');

  ok := false;
  begin
    perform public.criar_secao_galeria(v_gal, 'buffet');
  exception when others then ok := position('Já existe' in sqlerrm) > 0;
  end;
  perform public.afirma(ok, '"buffet" entrou ao lado de "Buffet"');

  ok := false;
  begin
    perform public.criar_secao_galeria(v_gal, '   ');
  exception when others then ok := position('Dê um nome' in sqlerrm) > 0;
  end;
  perform public.afirma(ok, 'secao sem nome foi aceita');

  -- a seção da OUTRA galeria, para o item 3
  v_alheia := (public.criar_secao_galeria(v_outra, 'Festa')->>'id')::uuid;
  perform public.afirma(v_alheia is not null,
    '"Festa" em outra galeria foi recusada — o nome e unico POR galeria, nao global');

  -- 2. A FOTO NASCE NA SEÇÃO, E MUDA DEPOIS --------------------------------
  v_a := public.registrar_item_galeria(v_gal, 'FESTA_001.jpg', 'foto',
           raiz || v_gal || '/FESTA_001.jpg', 'image/jpeg', 4000000,
           raiz || v_gal || '/mini/FESTA_001.jpg', null, 6000, 4000, null, v_festa);
  v_b := public.registrar_item_galeria(v_gal, 'SOLTA_002.jpg', 'foto',
           raiz || v_gal || '/SOLTA_002.jpg', 'image/jpeg', 4000000,
           raiz || v_gal || '/mini/SOLTA_002.jpg');
  v_c := public.registrar_item_galeria(v_gal, 'BUFFET_003.jpg', 'foto',
           raiz || v_gal || '/BUFFET_003.jpg', 'image/jpeg', 4000000,
           raiz || v_gal || '/mini/BUFFET_003.jpg', null, null, null, null, v_buffet);

  perform public.afirma(
    (select secao_id from public.galeria_itens where id = v_a) = v_festa,
    'a foto enviada para "Festa" nao ficou em "Festa"');
  perform public.afirma(
    (select secao_id from public.galeria_itens where id = v_b) is null,
    'a foto enviada sem secao ganhou uma');

  n := public.mover_itens_para_secao(array[v_b], v_buffet);
  perform public.afirma(n = 1, format('mover uma foto devolveu %s', n));
  perform public.afirma(
    (select secao_id from public.galeria_itens where id = v_b) = v_buffet,
    'a foto movida nao chegou em "Buffet"');

  n := public.mover_itens_para_secao(array[v_a, v_b], null);
  perform public.afirma(n = 2, 'mover duas para "sem secao" nao moveu duas');
  perform public.afirma(
    (select count(*) from public.galeria_itens where galeria_id = v_gal and secao_id is null) = 2,
    'mover para null nao soltou as fotos');
  perform public.mover_itens_para_secao(array[v_a], v_festa);
  perform public.mover_itens_para_secao(array[v_b], v_buffet);

  -- 3. FOTO NÃO ENTRA NA SEÇÃO DE OUTRA GALERIA ----------------------------
  ok := false;
  begin
    perform public.mover_itens_para_secao(array[v_a], v_alheia);
  exception when others then ok := position('outra galeria' in sqlerrm) > 0;
  end;
  perform public.afirma(ok, 'a funcao moveu uma foto para a secao de outra galeria');

  ok := false;
  begin
    perform public.registrar_item_galeria(v_gal, 'X.jpg', 'foto',
      raiz || v_gal || '/X.jpg', 'image/jpeg', 1, null, null, null, null, null, v_alheia);
  exception when others then ok := position('não é desta galeria' in sqlerrm) > 0;
  end;
  perform public.afirma(ok, 'o envio aceitou uma secao de outra galeria');

  -- Por fora da funcao: e o BANCO que tem de recusar.
  ok := false;
  begin
    update public.galeria_itens set secao_id = v_alheia where id = v_a;
  exception when foreign_key_violation then ok := true;
  end;
  perform public.afirma(ok,
    'o banco deixou uma foto apontar para a secao de outra galeria — a chave composta nao esta valendo');
  perform public.afirma(
    (select secao_id from public.galeria_itens where id = v_a) = v_festa,
    'a foto saiu de "Festa" na tentativa recusada');

  insert into ids values ('gal', v_gal), ('festa', v_festa), ('buffet', v_buffet),
                         ('a', v_a), ('b', v_b), ('c', v_c);
end $$;

-- 4. O LINK DO CLIENTE TRAZ AS SEÇÕES ---------------------------------------
-- `criar_link_galeria` e da equipe; `galeria_por_token` e da service role e a
-- Edge Function a chama. Aqui, como dono do banco.
insert into valores
select 'tok', token from public.criar_link_galeria((select id from ids where chave = 'gal'));
reset role;

do $$
declare
  v_r jsonb := public.galeria_por_token((select valor from valores where chave = 'tok'));
  v_itens jsonb;
begin
  perform public.afirma(v_r is not null, 'o token recem-criado nao abriu a galeria');
  perform public.afirma(jsonb_array_length(v_r->'secoes') = 2,
    format('o link devia trazer 2 secoes, trouxe %s', jsonb_array_length(v_r->'secoes')));
  perform public.afirma(v_r->'secoes'->0->>'nome' = 'Festa' and v_r->'secoes'->1->>'nome' = 'Buffet',
    'as secoes nao vieram na ordem em que foram criadas');
  perform public.afirma(
    (select count(*) from jsonb_array_elements(v_r->'itens') i
      where i->>'nome' = 'FESTA_001.jpg'
        and (i->>'secaoId')::uuid = (select id from ids where chave = 'festa')) = 1,
    'a foto de "Festa" nao chegou ao link com a secao dela');
  perform public.afirma(
    (select count(*) from jsonb_array_elements(v_r->'itens') i where i ? 'secaoId') = 3,
    'nem todo item do link traz o campo secaoId');
end $$;

-- 5. APAGAR A SEÇÃO SOLTA AS FOTOS, NÃO AS APAGA ----------------------------
set role authenticated;
set "teste.uid" = '10000000-0000-0000-0000-000000000002';

do $$
declare
  v_gal    uuid := (select id from ids where chave = 'gal');
  v_buffet uuid := (select id from ids where chave = 'buffet');
  v_r      jsonb;
  ok       boolean;
begin
  perform public.mover_itens_para_secao(
    array[(select id from ids where chave = 'c')], v_buffet);
  perform public.afirma(
    (select count(*) from public.galeria_itens where secao_id = v_buffet) = 2,
    'antes de apagar, "Buffet" devia ter 2 fotos');

  v_r := public.remover_secao_galeria(v_buffet);
  perform public.afirma(v_r->>'nome' = 'Buffet', 'a funcao nao disse qual secao saiu');
  perform public.afirma((v_r->>'itensSoltos')::int = 2,
    format('devia avisar 2 fotos soltas, avisou %s', v_r->>'itensSoltos'));

  perform public.afirma(
    (select count(*) from public.galeria_itens where galeria_id = v_gal) = 3,
    'APAGAR A SECAO APAGOU FOTO. As 3 tinham de continuar na galeria.');
  perform public.afirma(
    (select count(*) from public.galeria_itens where galeria_id = v_gal and secao_id is null) = 2,
    'as fotos da secao apagada nao voltaram para "sem secao"');
  perform public.afirma(
    not exists (select 1 from public.galeria_secoes where id = v_buffet),
    'a secao continua no banco');

  ok := false;
  begin
    perform public.remover_secao_galeria(v_buffet);
  exception when others then ok := position('não existe mais' in sqlerrm) > 0;
  end;
  perform public.afirma(ok, 'apagar secao que ja saiu passou calado');
end $$;

-- 6. O CLIENTE VÊ, E SÓ VÊ -------------------------------------------------
set "teste.uid" = '20000000-0000-0000-0000-00000000000a';

do $$
declare
  v_gal   uuid := (select id from ids where chave = 'gal');
  v_festa uuid := (select id from ids where chave = 'festa');
  v_a     uuid := (select id from ids where chave = 'a');
  ok      boolean;
begin
  -- Pelas lentes do RLS: a secao da galeria DELE aparece; a da outra, nao.
  perform public.afirma(
    (select count(*) from public.galeria_secoes) = 1,
    format('o cliente ve %s secoes; devia ver so a "Festa" da galeria dele',
           (select count(*) from public.galeria_secoes)));
  perform public.afirma(
    (select nome from public.galeria_secoes limit 1) = 'Festa',
    'o cliente esta vendo a secao errada');

  ok := false;
  begin
    perform public.criar_secao_galeria(v_gal, 'Decoração');
  exception when others then ok := position('não cria seção' in sqlerrm) > 0;
  end;
  perform public.afirma(ok, 'o CLIENTE criou uma secao');

  ok := false;
  begin
    perform public.mover_itens_para_secao(array[v_a], null);
  exception when others then ok := position('não move foto' in sqlerrm) > 0;
  end;
  perform public.afirma(ok, 'o CLIENTE moveu uma foto de secao');

  ok := false;
  begin
    perform public.remover_secao_galeria(v_festa);
  exception when others then ok := position('não tira seção' in sqlerrm) > 0;
  end;
  perform public.afirma(ok, 'o CLIENTE apagou uma secao');
  perform public.afirma(exists (select 1 from public.galeria_secoes where id = v_festa),
    'a secao sumiu mesmo com a recusa');
end $$;

-- E anon nem chega perto.
reset role;
do $$ begin
  perform public.afirma(
    not has_function_privilege('anon','public.criar_secao_galeria(uuid, text)','execute'),
    'anon chama criar_secao_galeria');
  perform public.afirma(
    not has_function_privilege('anon','public.remover_secao_galeria(uuid)','execute'),
    'anon chama remover_secao_galeria');
  perform public.afirma(
    not has_function_privilege('anon','public.mover_itens_para_secao(uuid[], uuid)','execute'),
    'anon chama mover_itens_para_secao');
  perform public.afirma(
    not has_table_privilege('anon','public.galeria_secoes','select'),
    'anon le galeria_secoes');
end $$;

select 'ok 56_smoke_secoes_da_galeria' as resultado;
