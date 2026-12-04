-- =============================================================================
-- 0095 — renomear e reordenar as seções da galeria
--
-- A 0094 nasceu sem as duas, de propósito, e a dona pediu: "pode fazer".
--
-- RENOMEAR: "Decoracao" sem cedilha vai para o link da cliente. Até aqui a
-- saída era remover a seção e criar de novo — e mover as fotos de volta.
-- Agora é trocar o nome. As mesmas regras de criar valem: nome aparado, até
-- 60 letras, único na galeria sem distinguir maiúsculas. A própria seção
-- não conta como repetida, senão "festa" → "Festa" seria recusado.
--
-- REORDENAR: a ordem em que a cliente navega é decisão da dona, não a ordem
-- em que ela se lembrou de criar. "Festa" primeiro, "Decoração" por último.
-- A função recebe a lista inteira, na ordem, e exige que seja EXATAMENTE o
-- conjunto de seções da galeria, uma vez cada: lista pela metade deixaria
-- duas seções com a mesma ordem, e um id de outra galeria reordenaria a
-- entrega de outro cliente. Ordem fica 1, 2, 3… de novo, sem buraco.
-- =============================================================================

create or replace function public.renomear_secao_galeria(p_secao uuid, p_nome text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_nome    text := btrim(coalesce(p_nome, ''));
  v_galeria uuid;
  v_antigo  text;
begin
  if not public.usuario_edita() then
    raise exception 'Seu acesso não renomeia seção da galeria.';
  end if;

  select galeria_id, nome into v_galeria, v_antigo
    from public.galeria_secoes where id = p_secao;
  if v_galeria is null then
    raise exception 'Esta seção não existe mais. Recarregue a galeria.';
  end if;
  if length(v_nome) = 0 then
    raise exception 'Dê um nome à seção. Ex.: Festa, Buffet, Decoração.';
  end if;
  if length(v_nome) > 60 then
    raise exception 'O nome da seção é longo demais: até 60 letras.';
  end if;
  if exists (select 1 from public.galeria_secoes
              where galeria_id = v_galeria
                and id <> p_secao
                and lower(btrim(nome)) = lower(v_nome)) then
    raise exception 'Já existe uma seção "%" nesta galeria.', v_nome;
  end if;

  update public.galeria_secoes set nome = v_nome where id = p_secao;

  return jsonb_build_object('id', p_secao, 'nome', v_nome, 'nomeAntigo', v_antigo);
end;
$$;

create or replace function public.reordenar_secoes_galeria(p_galeria uuid, p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_quantas  integer;
  v_distintos integer;
  v_batem    integer;
begin
  if not public.usuario_edita() then
    raise exception 'Seu acesso não reordena seção da galeria.';
  end if;
  if not exists (select 1 from public.galerias where id = p_galeria) then
    raise exception 'Galeria não encontrada.';
  end if;

  select count(*) into v_quantas from public.galeria_secoes where galeria_id = p_galeria;
  select count(distinct u) into v_distintos from unnest(coalesce(p_ids, '{}'::uuid[])) u;
  select count(*) into v_batem
    from public.galeria_secoes s
   where s.galeria_id = p_galeria and s.id = any(p_ids);

  -- A lista tem de ser a galeria inteira, uma vez cada, e nada de fora.
  if v_distintos <> cardinality(coalesce(p_ids, '{}'::uuid[]))
     or v_distintos <> v_quantas
     or v_batem <> v_quantas then
    raise exception 'Para reordenar, liste todas as seções desta galeria, uma vez cada. Recarregue e tente de novo.';
  end if;

  update public.galeria_secoes s
     set ordem = n.posicao
    from unnest(p_ids) with ordinality as n(id, posicao)
   where s.id = n.id and s.galeria_id = p_galeria;

  return v_quantas;
end;
$$;

revoke all on function public.renomear_secao_galeria(uuid, text) from public, anon;
revoke all on function public.reordenar_secoes_galeria(uuid, uuid[]) from public, anon;
grant execute on function public.renomear_secao_galeria(uuid, text) to authenticated, service_role;
grant execute on function public.reordenar_secoes_galeria(uuid, uuid[]) to authenticated, service_role;

comment on function public.renomear_secao_galeria(uuid, text) is
  'Troca o nome da secao, com as regras de criar: aparado, ate 60, unico na galeria.';
comment on function public.reordenar_secoes_galeria(uuid, uuid[]) is
  'Recebe TODAS as secoes da galeria na ordem desejada e grava ordem 1..n. Lista parcial e recusada.';
