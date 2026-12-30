-- Escolha de quais vendas descontar ao ligar a baixa automática.
--
-- 1. sincronizacao_conta.vendas_desde: corte escolhido. Nulo: vale a data da importação.
-- 2. ligar_baixa_vendas: único caminho para ligar a baixa, com o corte na mesma transação.
-- 3. configurar_sincronizacao deixa de ligar a baixa, para não haver outro caminho.
-- 4. registrar_venda_mercado_livre respeita o corte, sem a folga da importação.
-- 5. Trocar de loja também zera o corte.

-- 1. O corte -------------------------------------------------------------------------------------

alter table sincronizacao_conta
  add column vendas_desde timestamptz; -- nulo: desconta desde a importação, como antes


-- 2. Ligar a baixa -------------------------------------------------------------------------------

-- p_desde_agora verdadeiro: o corte e a conferência começam agora.
-- Falso: na primeira vez não há corte; ao religar, mantém o corte e o ponto da conferência.
create function ligar_baixa_vendas(p_desde_agora boolean) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_conta uuid;
begin
  if v_user is null then
    raise exception 'nao_autenticado';
  end if;
  if p_desde_agora is null then
    raise exception 'escolha_invalida';
  end if;

  select id into v_conta
    from contas_canal
   where user_id = v_user
     and canal = 'mercado_livre';

  if v_conta is null then
    raise exception 'conta_nao_encontrada';
  end if;

  insert into sincronizacao_conta as s (conta_id, user_id, vendas_ativas, vendas_desde, vendas_conferidas_em)
  values (
    v_conta,
    v_user,
    true,
    case when p_desde_agora then now() end,
    case when p_desde_agora then now() end
  )
  on conflict (conta_id) do update
     set vendas_ativas = true,
         vendas_desde = case when p_desde_agora then now() else s.vendas_desde end,
         vendas_conferidas_em = case when p_desde_agora then now() else s.vendas_conferidas_em end,
         atualizada_em = now()
   -- Uma aba antiga não pode mover o corte de uma baixa que já está ligada.
   where not s.vendas_ativas;
end;
$$;

revoke execute on function ligar_baixa_vendas(boolean) from public, anon;
grant execute on function ligar_baixa_vendas(boolean) to authenticated;


-- 3. configurar_sincronizacao só desliga a baixa -------------------------------------------------

create or replace function configurar_sincronizacao(p_vendas boolean default null, p_pausa boolean default null)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_conta uuid;
begin
  if v_user is null then
    raise exception 'nao_autenticado';
  end if;

  select id into v_conta
    from contas_canal
   where user_id = v_user
     and canal = 'mercado_livre';

  if v_conta is null then
    raise exception 'conta_nao_encontrada';
  end if;

  -- Ligar a baixa passa pela escolha do corte. Sem isto, uma aba antiga religaria sem perguntar.
  if p_vendas then
    raise exception 'ligar_pela_escolha';
  end if;

  insert into sincronizacao_conta as s (conta_id, user_id, vendas_ativas, pausa_ativa, pausa_desde)
  values (v_conta, v_user, false, coalesce(p_pausa, false),
          case when p_pausa then now() end)
  on conflict (conta_id) do update
     set vendas_ativas = coalesce(p_vendas, s.vendas_ativas),
         pausa_ativa = coalesce(p_pausa, s.pausa_ativa),
         pausa_desde = case when p_pausa and not s.pausa_ativa then now() else s.pausa_desde end,
         atualizada_em = now();
end;
$$;

revoke execute on function configurar_sincronizacao(boolean, boolean) from public, anon;
grant execute on function configurar_sincronizacao(boolean, boolean) to authenticated;


-- 4. O corte na hora de descontar ----------------------------------------------------------------

create or replace function registrar_venda_mercado_livre(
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
  v_desde timestamptz;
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

  select vendas_desde into v_desde
    from sincronizacao_conta
   where conta_id = p_conta_id
     and user_id = p_user_id;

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

    -- O corte escolhido pelo vendedor vale no segundo, sem a folga da importação.
    if v_desde is not null and p_vendido_em < v_desde then
      return 'antes_do_corte';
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


-- 5. Outra loja ----------------------------------------------------------------------------------

create or replace function desligar_sincronizacao_ao_trocar_loja() returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update sincronizacao_conta
     set vendas_ativas = false,
         vendas_conferidas_em = null,
         vendas_desde = null,
         pausa_ativa = false,
         ultimo_erro = null,
         atualizada_em = now()
   where conta_id = new.id;
  return null;
end;
$$;

revoke execute on function desligar_sincronizacao_ao_trocar_loja() from public, anon, authenticated;
