-- Salva a peça e o anúncio do Enjoei juntos: se um falha, o outro também não muda.
-- O app gravava a peça e depois o link, em chamadas separadas. Uma falha no meio deixava a
-- peça salva sem o link, e o vendedor podia cadastrar de novo achando que nada foi salvo.
--
-- O anúncio do Enjoei passa a guardar o preço que o vendedor informa. O Enjoei não tem API,
-- então a peça que só está lá ficava sem preço e fora do valor do estoque.
--
-- p_id nulo cadastra uma peça nova. Na edição, p_versao é o atualizado_em que a ficha
-- mostrou: se a peça mudou depois disso, por uma venda por exemplo, nada é salvo.
-- p_enjoei_url nulo tira o anúncio do Enjoei da peça.
--
-- O on conflict usa o índice anuncios_um_enjoei_por_peca_idx, da 0012.
create or replace function salvar_peca(
  p_id uuid,
  p_versao timestamptz,
  p_titulo text,
  p_sku text,
  p_quantidade integer,
  p_custo_centavos integer,
  p_enjoei_url text,
  p_enjoei_preco_centavos integer
) returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_id uuid;
begin
  if v_user is null then
    raise exception 'nao_autenticado';
  end if;

  if p_titulo is null or length(trim(p_titulo)) = 0
     or p_quantidade is null or p_quantidade < 0
     or p_custo_centavos is null or p_custo_centavos < 0
     or (p_enjoei_preco_centavos is not null
         and (p_enjoei_url is null or p_enjoei_preco_centavos <= 0)) then
    raise exception 'peca_invalida';
  end if;

  if p_id is null then
    insert into produtos (user_id, titulo, sku, quantidade, custo_centavos)
    values (v_user, trim(p_titulo), p_sku, p_quantidade, p_custo_centavos)
    returning id into v_id;
  else
    update produtos
       set titulo = trim(p_titulo),
           sku = p_sku,
           quantidade = p_quantidade,
           custo_centavos = p_custo_centavos,
           atualizado_em = now()
     where id = p_id
       and user_id = v_user
       and atualizado_em = p_versao
    returning id into v_id;

    if v_id is null then
      raise exception 'peca_mudou';
    end if;
  end if;

  if p_enjoei_url is null then
    delete from anuncios
     where produto_id = v_id
       and user_id = v_user
       and canal = 'enjoei';
  else
    insert into anuncios (user_id, produto_id, canal, url, preco_centavos)
    values (v_user, v_id, 'enjoei', p_enjoei_url, p_enjoei_preco_centavos)
    on conflict (user_id, produto_id) where canal = 'enjoei'
    do update set url = excluded.url,
                  preco_centavos = excluded.preco_centavos,
                  atualizado_em = now();
  end if;

  return v_id;
end;
$$;

grant execute on function salvar_peca(uuid, timestamptz, text, text, integer, integer, text, integer)
  to authenticated;
