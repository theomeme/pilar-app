-- Junta duas peças do vendedor numa só, com um estoque e todos os anúncios.
-- Resolve a duplicata de quem cadastrou a peça à mão e depois importou o mesmo
-- item do Mercado Livre. A reimportação procura o anúncio pelo id do canal e não
-- troca a peça dele, então a junção continua valendo.
--
-- Valem o título, o SKU, o custo e o estoque de p_fica_id. Os estoques nunca são
-- somados, porque as duas linhas falam da mesma peça física.
--
-- Dois casos podem levar a vender a peça de novo. Eles param com erro até o
-- vendedor responder:
--   confirmar_estoque: a peça que sai foi vendida ou está sem estoque, e a que
--     fica ainda tem unidades. p_estoque diz quantas restam.
--   confirmar_enjoei: cada peça tem um link diferente do Enjoei, e o Pilar guarda
--     um por peça. p_enjoei_encerrado confirma que o outro anúncio saiu do ar.
--
-- A função troca pedidos.anuncio_id e eventos_sync.anuncio_id. Se outra migration
-- tirar do vendedor o update nessas tabelas, ela precisa manter essa coluna.
create or replace function juntar_pecas(
  p_sai_id uuid,
  p_fica_id uuid,
  p_estoque integer default null,
  p_enjoei_encerrado boolean default false
) returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_sai produtos;
  v_fica produtos;
  v_estoque integer;
  v_enjoei anuncios;
begin
  if v_user is null then
    raise exception 'nao_autenticado';
  end if;

  if p_sai_id = p_fica_id then
    raise exception 'mesma_peca';
  end if;

  if p_estoque < 0 then
    raise exception 'estoque_invalido';
  end if;

  -- Trava as duas na mesma ordem em qualquer chamada, para que duas junções ao
  -- mesmo tempo não esperem uma pela outra e uma venda não entre no meio.
  perform 1
     from produtos
    where id in (p_sai_id, p_fica_id)
      and user_id = v_user
    order by id
      for update;

  select * into v_sai from produtos where id = p_sai_id and user_id = v_user;
  select * into v_fica from produtos where id = p_fica_id and user_id = v_user;
  if v_sai.id is null or v_fica.id is null then
    raise exception 'peca_nao_encontrada';
  end if;

  if v_fica.quantidade > 0 and p_estoque is null and (
    v_sai.quantidade = 0
    or exists (
      select 1
        from pedidos p
        join anuncios a on a.id = p.anuncio_id
       where a.produto_id = p_sai_id
         and a.user_id = v_user
         and p.user_id = v_user
    )
  ) then
    raise exception 'confirmar_estoque';
  end if;

  -- A junção pode baixar o estoque, nunca aumentar: uma venda registrada enquanto
  -- o vendedor respondia continua valendo.
  v_estoque := least(v_fica.quantidade, coalesce(p_estoque, v_fica.quantidade));

  select * into v_enjoei
    from anuncios
   where produto_id = p_fica_id
     and user_id = v_user
     and canal = 'enjoei'
   order by (status = 'ativo') desc, atualizado_em desc
   limit 1;

  if v_enjoei.id is not null then
    if not coalesce(p_enjoei_encerrado, false) and exists (
      select 1
        from anuncios
       where produto_id = p_sai_id
         and user_id = v_user
         and canal = 'enjoei'
         and status = 'ativo'
         and url is distinct from v_enjoei.url
    ) then
      raise exception 'confirmar_enjoei';
    end if;

    -- As vendas e o log do link que sai passam para o que fica.
    update pedidos
       set anuncio_id = v_enjoei.id
     where user_id = v_user
       and anuncio_id in (
         select id from anuncios
          where produto_id = p_sai_id and user_id = v_user and canal = 'enjoei'
       );

    update eventos_sync
       set anuncio_id = v_enjoei.id
     where user_id = v_user
       and anuncio_id in (
         select id from anuncios
          where produto_id = p_sai_id and user_id = v_user and canal = 'enjoei'
       );

    delete from anuncios
     where produto_id = p_sai_id
       and user_id = v_user
       and canal = 'enjoei';
  end if;

  update anuncios
     set produto_id = p_fica_id, atualizado_em = now()
   where produto_id = p_sai_id
     and user_id = v_user;

  update produtos
     set quantidade = v_estoque, atualizado_em = now()
   where id = p_fica_id
     and user_id = v_user;

  -- Sem estoque, todo anúncio ainda ativo precisa de pausa, inclusive o que
  -- acabou de chegar. Quem já tem uma pausa pendente não ganha outra.
  if v_estoque = 0 then
    insert into eventos_sync (user_id, anuncio_id, acao, status)
    select v_user, a.id,
           case when a.canal = 'enjoei' then 'alertar_enjoei' else 'pausar' end,
           case when a.canal = 'enjoei' then 'alerta_manual'::status_sync else 'pendente'::status_sync end
      from anuncios a
     where a.produto_id = p_fica_id
       and a.user_id = v_user
       and a.status = 'ativo'
       and not exists (
         select 1
           from eventos_sync e
          where e.anuncio_id = a.id
            and e.user_id = v_user
            and e.status in ('pendente', 'alerta_manual')
       );
  end if;

  delete from produtos
   where id = p_sai_id
     and user_id = v_user;

  return v_estoque;
end;
$$;
