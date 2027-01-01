-- Escolha de quais vendas descontar ao ligar a baixa automática.
--
-- 1. sincronizacao_conta.vendas_desde: corte escolhido. Nulo: vale a data da importação.
-- 2. ponto_baixa_loja: o mesmo ponto, por vendedor e loja. Desconectar apaga a conta e a
--    linha de sincronizacao_conta; este ponto fica, para a mesma loja não recomeçar da importação.
-- 3. ligar_baixa_vendas: único caminho para ligar a baixa, com o corte na mesma transação.
-- 4. configurar_sincronizacao deixa de ligar a baixa, para não haver outro caminho.
-- 5. registrar_venda_mercado_livre respeita o corte, sem a folga da importação.
-- 6. Trocar de loja também zera o corte da conta atual. O ponto da loja anterior continua guardado.
-- 7. controle_aviso_ml limita aviso repetido do mesmo pedido e avisos demais da mesma loja.
--    Só a rotina do servidor lê e grava. Linhas com mais de 2 horas saem na própria reserva.
--
-- Pode rodar de novo num banco que já tem a versão anterior desta migration.

-- 1. O corte -------------------------------------------------------------------------------------

alter table sincronizacao_conta
  add column if not exists vendas_desde timestamptz; -- nulo: desconta desde a importação, como antes


-- 2. O ponto que sobrevive ao desconectar --------------------------------------------------------

create table if not exists ponto_baixa_loja (
  user_id uuid not null references auth.users (id) on delete cascade,
  id_externo text not null, -- id da loja no Mercado Livre
  vendas_desde timestamptz, -- nulo: a baixa começou desde a importação
  vendas_conferidas_em timestamptz,
  primary key (user_id, id_externo)
);

alter table ponto_baixa_loja enable row level security;
drop policy if exists "dono" on ponto_baixa_loja;
create policy "dono" on ponto_baixa_loja
  for select to authenticated
  using ((select auth.uid()) = user_id);

revoke all on ponto_baixa_loja from anon, authenticated, service_role;
grant select on ponto_baixa_loja to authenticated;
grant select, insert, update on ponto_baixa_loja to service_role;

-- Copia o ponto da conta que ainda está conectada, inclusive se a baixa já foi desligada.
insert into ponto_baixa_loja (user_id, id_externo, vendas_desde, vendas_conferidas_em)
select c.user_id, c.id_externo, s.vendas_desde, s.vendas_conferidas_em
  from sincronizacao_conta s
  join contas_canal c on c.id = s.conta_id and c.user_id = s.user_id
 where c.canal = 'mercado_livre'
   and c.id_externo is not null
   and (s.vendas_ativas or s.vendas_desde is not null or s.vendas_conferidas_em is not null)
on conflict (user_id, id_externo) do nothing;

create or replace function guardar_ponto_baixa_loja() returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_loja text;
begin
  -- Só grava depois que a baixa desta loja já foi ligada alguma vez.
  if not new.vendas_ativas and new.vendas_desde is null and new.vendas_conferidas_em is null then
    return null;
  end if;

  select id_externo into v_loja
    from contas_canal
   where id = new.conta_id
     and user_id = new.user_id
     and canal = 'mercado_livre';

  if v_loja is null then
    return null;
  end if;

  insert into ponto_baixa_loja (user_id, id_externo, vendas_desde, vendas_conferidas_em)
  values (new.user_id, v_loja, new.vendas_desde, new.vendas_conferidas_em)
  on conflict (user_id, id_externo) do update
     set vendas_desde = excluded.vendas_desde,
         vendas_conferidas_em = excluded.vendas_conferidas_em;
  return null;
end;
$$;

revoke execute on function guardar_ponto_baixa_loja() from public, anon, authenticated;

drop trigger if exists sincronizacao_conta_guardar_ponto on sincronizacao_conta;
create trigger sincronizacao_conta_guardar_ponto
  after insert or update of vendas_ativas, vendas_desde, vendas_conferidas_em
  on sincronizacao_conta
  for each row
  execute function guardar_ponto_baixa_loja();


-- 3. Ligar a baixa -------------------------------------------------------------------------------

-- p_desde_agora verdadeiro: o corte e a conferência começam agora.
-- Falso: na primeira vez desta loja não há corte; ao religar, inclusive depois de reconectar
-- a mesma loja, mantém o corte e o ponto da conferência.
create or replace function ligar_baixa_vendas(p_desde_agora boolean) returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_conta uuid;
  v_loja text;
  v_desde timestamptz;
  v_conferida timestamptz;
begin
  if v_user is null then
    raise exception 'nao_autenticado';
  end if;
  if p_desde_agora is null then
    raise exception 'escolha_invalida';
  end if;

  select id, id_externo into v_conta, v_loja
    from contas_canal
   where user_id = v_user
     and canal = 'mercado_livre';

  if v_conta is null then
    raise exception 'conta_nao_encontrada';
  end if;

  -- Desconectar apaga a linha da conta, e trocar de loja a limpa. O ponto de cada loja em que já
  -- houve baixa continua guardado, sempre igual ao da linha enquanto a loja está conectada.
  if not p_desde_agora and v_loja is not null then
    select vendas_desde, vendas_conferidas_em
      into v_desde, v_conferida
      from ponto_baixa_loja
     where user_id = v_user
       and id_externo = v_loja;
  end if;

  insert into sincronizacao_conta as s (conta_id, user_id, vendas_ativas, vendas_desde, vendas_conferidas_em)
  values (
    v_conta,
    v_user,
    true,
    case when p_desde_agora then now() else v_desde end,
    case when p_desde_agora then now() else v_conferida end
  )
  on conflict (conta_id) do update
     set vendas_ativas = true,
         vendas_desde = excluded.vendas_desde,
         vendas_conferidas_em = excluded.vendas_conferidas_em,
         atualizada_em = now()
   -- Uma aba antiga não pode mover o corte de uma baixa que já está ligada.
   where not s.vendas_ativas;
end;
$$;

revoke execute on function ligar_baixa_vendas(boolean) from public, anon;
grant execute on function ligar_baixa_vendas(boolean) to authenticated;


-- 4. configurar_sincronizacao só desliga a baixa -------------------------------------------------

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


-- 5. O corte na hora de descontar ----------------------------------------------------------------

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


-- 6. Outra loja ----------------------------------------------------------------------------------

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


-- 7. Limite dos avisos de pedido -----------------------------------------------------------------

-- controle_aviso_ml é deliberadamente invisível ao vendedor: RLS ligada, sem política
-- e sem grant para authenticated nem anon. Só a rotina do servidor (service_role) lê e grava.
create table if not exists controle_aviso_ml (
  user_id uuid not null references auth.users (id) on delete cascade,
  loja_id text not null,
  chave text not null, -- pedido:<id> ou minuto:<início da janela>
  visto_em timestamptz not null,
  quantidade integer not null default 1,
  primary key (user_id, loja_id, chave)
);

alter table controle_aviso_ml enable row level security;
revoke all on controle_aviso_ml from anon, authenticated, service_role;
grant select, insert, update, delete on controle_aviso_ml to service_role;

-- Uma chamada reserva o aviso. O mesmo pedido só passa de novo depois de 15 segundos.
-- A loja passa no máximo 30 avisos por minuto. As duas checagens são o próprio insert.
create or replace function reservar_aviso_pedido(p_user_id uuid, p_loja_id text, p_pedido_id text)
returns boolean
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_chave text;
begin
  if p_user_id is null or p_loja_id is null or length(p_loja_id) = 0
     or p_pedido_id is null or length(p_pedido_id) = 0 then
    return false;
  end if;

  -- A limpeza fica no mesmo vendedor e na mesma loja da reserva.
  delete from controle_aviso_ml
   where user_id = p_user_id
     and loja_id = p_loja_id
     and visto_em < now() - interval '2 hours';

  insert into controle_aviso_ml as c (user_id, loja_id, chave, visto_em, quantidade)
  values (p_user_id, p_loja_id, 'pedido:' || p_pedido_id, now(), 1)
  on conflict (user_id, loja_id, chave) do update
     set visto_em = now(),
         quantidade = 1
   where c.visto_em < now() - interval '15 seconds'
  returning chave into v_chave;

  if v_chave is null then
    return false;
  end if;

  insert into controle_aviso_ml as c (user_id, loja_id, chave, visto_em, quantidade)
  values (
    p_user_id,
    p_loja_id,
    'minuto:' || to_char(date_trunc('minute', now()), 'YYYY-MM-DD"T"HH24:MI:SS'),
    now(),
    1
  )
  on conflict (user_id, loja_id, chave) do update
     set quantidade = c.quantidade + 1,
         visto_em = now()
   where c.quantidade < 30
  returning chave into v_chave;

  return v_chave is not null;
end;
$$;

revoke execute on function reservar_aviso_pedido(uuid, text, text) from public, anon, authenticated;
grant execute on function reservar_aviso_pedido(uuid, text, text) to service_role;
