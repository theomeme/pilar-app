-- Importação dos anúncios do Mercado Livre e valor do estoque a preço de venda.
-- A 0001–0004 já foram mergeadas e não podem ser editadas (ARQ-002).
-- A peça e o anúncio nascem juntos: falha no meio não deixa peça sem anúncio
-- nem anúncio sem peça. Reimportar não mexe em quantidade nem custo.
-- Anúncio encerrado que ainda não existe no Pilar não cria peça.
-- O valor do estoque passa a ser preço de venda × quantidade da peça.
-- O custo continua gravado, mas sai deste total.

create or replace function importar_anuncio_mercado_livre(
  p_conta_id uuid,
  p_id_externo text,
  p_url text,
  p_titulo text,
  p_preco_centavos integer,
  p_quantidade integer,
  p_status status_anuncio
) returns text
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_anuncio uuid;
  v_produto uuid;
begin
  if v_user is null then
    raise exception 'nao_autenticado';
  end if;

  if p_conta_id is null
     or p_id_externo is null or length(trim(p_id_externo)) = 0
     or p_titulo is null or length(trim(p_titulo)) = 0
     or p_quantidade is null or p_quantidade < 0
     or p_status is null
     or (p_preco_centavos is not null and p_preco_centavos < 0) then
    raise exception 'anuncio_invalido';
  end if;

  if not exists (
    select 1
      from contas_canal
     where id = p_conta_id
       and user_id = v_user
       and canal = 'mercado_livre'
  ) then
    raise exception 'conta_invalida';
  end if;

  select id, produto_id
    into v_anuncio, v_produto
    from anuncios
   where user_id = v_user
     and canal = 'mercado_livre'
     and id_externo = p_id_externo
   for update;

  if v_anuncio is not null then
    update anuncios
       set conta_id = p_conta_id,
           url = p_url,
           titulo = trim(p_titulo),
           preco_centavos = p_preco_centavos,
           status = p_status,
           atualizado_em = now()
     where id = v_anuncio
       and user_id = v_user;
    return 'atualizado';
  end if;

  if p_status = 'encerrado' then
    return 'ignorado';
  end if;

  insert into produtos (user_id, titulo, quantidade, custo_centavos)
  values (v_user, trim(p_titulo), p_quantidade, 0)
  returning id into v_produto;

  insert into anuncios (
    user_id, produto_id, conta_id, canal, id_externo, url, titulo, preco_centavos, status
  ) values (
    v_user, v_produto, p_conta_id, 'mercado_livre', trim(p_id_externo), p_url,
    trim(p_titulo), p_preco_centavos, p_status
  );

  return 'criado';
end;
$$;

-- Recria a view com security_invoker para o RLS do vendedor continuar valendo.
drop view if exists valor_estoque;

create view valor_estoque
with (security_invoker = true) as
select
  p.user_id,
  coalesce(sum(p.quantidade), 0) as pecas,
  coalesce(sum(p.quantidade * preco.preco_centavos), 0) as valor_centavos,
  count(*) filter (where preco.preco_centavos is null) as pecas_sem_preco
from produtos p
left join lateral (
  select a.preco_centavos
    from anuncios a
   where a.produto_id = p.id
     and a.user_id = p.user_id
     and a.preco_centavos is not null
   order by
     case when a.canal = 'mercado_livre' then 0 else 1 end,
     case when a.status = 'ativo' then 0 else 1 end,
     a.atualizado_em desc
   limit 1
) preco on true
group by p.user_id;
