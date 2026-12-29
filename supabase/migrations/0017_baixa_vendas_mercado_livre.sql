-- Baixa automática: cada venda paga no Mercado Livre desconta o estoque da peça no Pilar.
--
-- Sozinha, não muda nada: só a rotina do servidor chama as funções de venda, e cada vendedor liga
-- a opção em Canais.
--
-- 1. pedidos: quanto a venda descontou e se ela foi cancelada.
-- 2. registrar_venda_mercado_livre: desconta um item de um pedido, uma vez só.
-- 3. marcar_venda_cancelada: avisa o vendedor, sem devolver o estoque.
-- 4. Reconectar a conta limpa o erro da última conferência.


-- 1. O que cada venda fez no estoque -------------------------------------------------------------

alter table pedidos
  -- Menor que quantidade: faltou estoque. Nulo: venda registrada à mão, que sempre desconta tudo.
  add column quantidade_baixada integer check (quantidade_baixada >= 0),
  -- Quando o Pilar soube do cancelamento, não quando ele aconteceu no canal.
  add column cancelado_em timestamptz;


-- 2. Registrar uma venda -------------------------------------------------------------------------

-- Um item de um pedido pago. Pode ser chamada quantas vezes for: o mesmo aviso chega repetido, e a
-- conferência lê de novo as últimas horas. O que devolve:
--
--   baixada      descontou o estoque
--   sem_estoque  a venda passou do que havia: o estoque foi a zero e o vendedor recebe um aviso
--   repetida     este item já tinha contado
--   anterior     vendido antes de o anúncio entrar no Pilar, já fora da quantidade importada
--   sem_anuncio  o anúncio não está no Pilar, ou a peça dele foi excluída
--   desligada    o vendedor desligou a baixa, trocou de loja ou desconectou
--
-- A chave do servidor ignora a RLS, e por isso cada consulta filtra por p_user_id. O anúncio é
-- achado pelo vendedor, e não pela conta, porque desconectar limpa anuncios.conta_id.
create function registrar_venda_mercado_livre(
  p_user_id uuid,
  p_conta_id uuid,
  p_pedido_externo text,
  p_item_externo text,
  p_quantidade integer,
  p_bruto_centavos integer,
  p_vendido_em timestamptz
) returns text
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_anuncio uuid;
  v_produto uuid;
  v_criado_em timestamptz;
  v_estoque integer;
  v_baixa integer;
  v_pedido uuid;
begin
  if p_pedido_externo is null or length(trim(p_pedido_externo)) = 0
     or p_quantidade is null or p_quantidade < 1
     or p_bruto_centavos is null or p_bruto_centavos < 0
     or p_vendido_em is null then
    raise exception 'venda_invalida';
  end if;

  if not exists (
    select 1
      from sincronizacao_conta
     where conta_id = p_conta_id
       and user_id = p_user_id
       and vendas_ativas
  ) then
    return 'desligada';
  end if;

  -- juntar_pecas pode passar o anúncio para outra peça enquanto a venda espera a trava. Só vale
  -- a peça que ainda é a do anúncio depois de travada.
  loop
    select id, produto_id, criado_em
      into v_anuncio, v_produto, v_criado_em
      from anuncios
     where user_id = p_user_id
       and canal = 'mercado_livre'
       and id_externo = p_item_externo;

    if v_produto is null then
      return 'sem_anuncio';
    end if;

    -- A importação lê a loja inteira e só depois grava, então a quantidade pode ser alguns minutos
    -- mais velha que o anúncio. Na dúvida, desconta: faltar no Pilar é melhor que vender duas vezes.
    if p_vendido_em < v_criado_em - interval '5 minutes' then
      return 'anterior';
    end if;

    select quantidade
      into v_estoque
      from produtos
     where id = v_produto
       and user_id = p_user_id
       for update;

    exit when exists (
      select 1
        from anuncios
       where id = v_anuncio
         and user_id = p_user_id
         and produto_id = v_produto
    );
  end loop;

  v_baixa := least(v_estoque, p_quantidade);

  insert into pedidos (user_id, canal, id_externo, anuncio_id, quantidade, quantidade_baixada,
                       bruto_centavos, vendido_em)
  values (p_user_id, 'mercado_livre', p_pedido_externo || ':' || p_item_externo, v_anuncio,
          p_quantidade, v_baixa, p_bruto_centavos, p_vendido_em)
  on conflict (user_id, canal, id_externo) do nothing
  returning id into v_pedido;

  if v_pedido is null then
    return 'repetida';
  end if;

  -- atualizado_em também impede que uma ficha aberta em outra aba grave o estoque antigo por cima.
  update produtos
     set quantidade = v_estoque - v_baixa, atualizado_em = now()
   where id = v_produto
     and user_id = p_user_id;

  insert into eventos_sync (user_id, pedido_id, anuncio_id, acao, status, concluido_em)
  values (p_user_id, v_pedido, v_anuncio, 'baixar_estoque', 'ok', now());

  if v_baixa = v_estoque then
    perform agendar_pausas(p_user_id, v_produto, v_pedido, v_anuncio);
  end if;

  if v_baixa < p_quantidade then
    insert into eventos_sync (user_id, pedido_id, anuncio_id, acao, status)
    values (p_user_id, v_pedido, v_anuncio, 'venda_sem_estoque', 'alerta_manual');
    return 'sem_estoque';
  end if;

  return 'baixada';
end;
$$;

revoke execute on function registrar_venda_mercado_livre(uuid, uuid, text, text, integer, integer, timestamptz)
  from public, anon, authenticated;
grant execute on function registrar_venda_mercado_livre(uuid, uuid, text, text, integer, integer, timestamptz)
  to service_role;


-- 3. Venda cancelada -----------------------------------------------------------------------------

-- Avisa uma vez por item vendido. O estoque não volta sozinho: só o vendedor sabe se a peça voltou
-- e em que estado. Pedido cancelado antes de contar não tem linha aqui, e nada acontece.
create function marcar_venda_cancelada(p_user_id uuid, p_pedido_externo text) returns void
language sql
security invoker
set search_path = public
as $$
  with canceladas as (
    update pedidos
       set cancelado_em = now()
     where user_id = p_user_id
       and canal = 'mercado_livre'
       and starts_with(id_externo, p_pedido_externo || ':')
       and cancelado_em is null
    returning id, anuncio_id
  )
  insert into eventos_sync (user_id, pedido_id, anuncio_id, acao, status)
  select p_user_id, id, anuncio_id, 'venda_cancelada', 'alerta_manual'
    from canceladas;
$$;

revoke execute on function marcar_venda_cancelada(uuid, text) from public, anon, authenticated;
grant execute on function marcar_venda_cancelada(uuid, text) to service_role;


-- 4. Reconectar ----------------------------------------------------------------------------------

-- Sem acesso às vendas, a rotina só tenta de novo depois de uma hora. Quem reconecta a mesma loja
-- já resolveu, então o erro sai da tela e a próxima execução tenta na hora. Outra loja é o caso de
-- contas_canal_trocar_loja, da 0016. Renovar o acesso não passa por aqui: não mexe em id_externo.
--
-- security definer porque quem reconecta é o vendedor, que não grava em sincronizacao_conta.
create function limpar_erro_ao_reconectar() returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update sincronizacao_conta
     set ultimo_erro = null, atualizada_em = now()
   where conta_id = new.id
     and ultimo_erro is not null;
  return null;
end;
$$;

revoke execute on function limpar_erro_ao_reconectar() from public, anon, authenticated;

create trigger contas_canal_reconectar
  after update of id_externo on contas_canal
  for each row
  when (old.id_externo is not distinct from new.id_externo)
  execute function limpar_erro_ao_reconectar();
