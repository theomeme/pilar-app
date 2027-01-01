-- Base da sincronização com o Mercado Livre: o que a baixa das vendas e a pausa automática vão
-- usar. Sozinha, não muda nada na tela do vendedor.
--
-- 1. anuncios.criado_em: a partir de quando uma venda baixa o estoque.
-- 2. contas_canal.renovando_ate: um servidor por vez renova o acesso ao Mercado Livre.
-- 3. sincronizacao_conta: o que o vendedor ligou. Tudo começa desligado.
-- 4. agendar_pausas: um lugar só decide quais anúncios precisam sair do ar.
-- 5. service_role: o que a rotina do servidor pode ler e gravar.


-- 1. Data de corte das vendas --------------------------------------------------------------------

-- Venda fechada antes de o anúncio entrar no Pilar já saiu da quantidade importada. Venda fechada
-- depois precisa baixar o estoque, mesmo que o vendedor só ligue a baixa automática mais tarde.
--
-- A importação lê a loja inteira e só depois grava. A quantidade pode então ser alguns minutos
-- mais velha que esta data, e quem comparar a venda com ela precisa dar essa folga.
alter table anuncios add column criado_em timestamptz not null default now();

-- Os anúncios que já existem herdam a data da peça, criada na mesma importação.
update anuncios a
   set criado_em = p.criado_em
  from produtos p
 where p.id = a.produto_id
   and p.user_id = a.user_id;


-- 2. Renovação do acesso -------------------------------------------------------------------------

-- O refresh token do Mercado Livre vale uma vez só. A importação que o vendedor pede e a rotina
-- do servidor rodam em máquinas diferentes, então quem vai renovar reserva a vez no banco.
alter table contas_canal add column renovando_ate timestamptz;

-- Devolve true para quem pode renovar agora. A reserva vence em 30 segundos, para a conta não
-- ficar presa se o servidor cair no meio.
--
-- Serve ao vendedor e à rotina do servidor. O vendedor passa pela RLS e só reserva a própria
-- conta. O servidor ignora a RLS, e por isso o filtro por p_user_id.
create function reservar_renovacao_token(p_user_id uuid, p_conta_id uuid) returns boolean
language plpgsql
security invoker
set search_path = public
as $$
begin
  update contas_canal
     set renovando_ate = now() + interval '30 seconds'
   where id = p_conta_id
     and user_id = p_user_id
     and (renovando_ate is null or renovando_ate < now());
  return found;
end;
$$;

revoke execute on function reservar_renovacao_token(uuid, uuid) from public, anon;
grant execute on function reservar_renovacao_token(uuid, uuid) to authenticated, service_role;


-- 3. O que o vendedor ligou ----------------------------------------------------------------------

create table sincronizacao_conta (
  conta_id uuid primary key,
  user_id uuid not null,
  vendas_ativas boolean not null default false,
  vendas_conferidas_em timestamptz,   -- até onde os pedidos já foram conferidos; nulo: nunca
  pausa_ativa boolean not null default false,
  pausa_desde timestamptz,            -- só as pausas pedidas depois disto rodam sozinhas
  ultimo_erro text,                   -- código curto, sem dado pessoal nem token
  atualizada_em timestamptz not null default now(),
  constraint sincronizacao_conta_conta_id_fkey
    foreign key (user_id, conta_id) references contas_canal (user_id, id) on delete cascade
);

alter table sincronizacao_conta enable row level security;
create policy "dono" on sincronizacao_conta for select using (auth.uid() = user_id);

-- O vendedor lê e muda só pela função abaixo. O revoke vem antes porque os bancos criados antes
-- de 30/10/2026 ainda liberam tudo em tabela nova.
revoke all on sincronizacao_conta from anon, authenticated, service_role;
grant select on sincronizacao_conta to authenticated;
grant select, update on sincronizacao_conta to service_role;

-- Liga ou desliga cada opção. Parâmetro nulo deixa a opção como está: uma aba antiga que mexe na
-- baixa não desliga a pausa que o vendedor ligou em outra.
create function configurar_sincronizacao(p_vendas boolean default null, p_pausa boolean default null)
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

  insert into sincronizacao_conta as s (conta_id, user_id, vendas_ativas, pausa_ativa, pausa_desde)
  values (v_conta, v_user, coalesce(p_vendas, false), coalesce(p_pausa, false),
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

-- Conectar de novo atualiza a mesma linha de contas_canal. Se vier outra loja, as opções desligam:
-- o vendedor ligou para a loja anterior, e a conferência dos pedidos não vale para esta.
--
-- security definer porque quem reconecta é o vendedor, que não grava em sincronizacao_conta.
create function desligar_sincronizacao_ao_trocar_loja() returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update sincronizacao_conta
     set vendas_ativas = false,
         vendas_conferidas_em = null,
         pausa_ativa = false,
         ultimo_erro = null,
         atualizada_em = now()
   where conta_id = new.id;
  return null;
end;
$$;

revoke execute on function desligar_sincronizacao_ao_trocar_loja() from public, anon, authenticated;

create trigger contas_canal_trocar_loja
  after update of id_externo on contas_canal
  for each row
  when (old.id_externo is distinct from new.id_externo)
  execute function desligar_sincronizacao_ao_trocar_loja();


-- 4. Quais anúncios precisam sair do ar ----------------------------------------------------------

-- A fila da pausa automática é o próprio eventos_sync: quando tentar de novo e até quando uma
-- execução segura o evento.
alter table eventos_sync
  add column proxima_tentativa_em timestamptz not null default now(),
  add column travado_ate timestamptz;

-- Pede a pausa dos anúncios de uma peça que ficou sem estoque. Toda função que zera o estoque
-- chama esta, para a regra não variar conforme o caminho da venda.
--
-- No Mercado Livre entra todo anúncio, mesmo o que o Pilar guarda como pausado ou encerrado: o
-- vendedor pode ter reativado direto no canal, e um anúncio em revisão volta ao ar sozinho. Quem
-- executar a pausa confere o status de verdade. No Enjoei não há como conferir, então só o ativo.
--
-- p_exceto é o anúncio em que a venda aconteceu.
create function agendar_pausas(
  p_user_id uuid,
  p_produto_id uuid,
  p_pedido_id uuid default null,
  p_exceto uuid default null
) returns void
language sql
security invoker
set search_path = public
as $$
  insert into eventos_sync (user_id, pedido_id, anuncio_id, acao, status)
  select p_user_id, p_pedido_id, a.id,
         case when a.canal = 'enjoei' then 'alertar_enjoei' else 'pausar' end,
         case when a.canal = 'enjoei' then 'alerta_manual'::status_sync else 'pendente'::status_sync end
    from anuncios a
   where a.produto_id = p_produto_id
     and a.user_id = p_user_id
     and a.id is distinct from p_exceto
     and (a.canal = 'mercado_livre' or a.status = 'ativo')
     -- Quem já tem uma pausa pendente não ganha outra. Avisos de outro tipo não contam, nem as
     -- pausas de antes de pausa_desde, que a rotina não executa.
     and not exists (
       select 1
         from eventos_sync e
         left join sincronizacao_conta s on s.user_id = e.user_id
        where e.anuncio_id = a.id
          and e.user_id = p_user_id
          and e.acao in ('pausar', 'alertar_enjoei')
          and e.status in ('pendente', 'alerta_manual')
          and (s.pausa_desde is null or e.criado_em >= s.pausa_desde)
     );
$$;

revoke execute on function agendar_pausas(uuid, uuid, uuid, uuid) from public, anon;
grant execute on function agendar_pausas(uuid, uuid, uuid, uuid) to authenticated, service_role;

-- As três funções que zeram o estoque passam a usar agendar_pausas. O resto de cada uma é igual
-- ao da migration de onde veio: 0003, 0008 e 0013.

create or replace function registrar_venda_manual(
  p_produto_id uuid,
  p_canal canal,
  p_bruto_centavos integer default 0,
  p_taxas_centavos integer default 0
) returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_restante integer;
  v_anuncio uuid;
  v_pedido uuid;
begin
  if v_user is null then
    raise exception 'nao_autenticado';
  end if;

  if p_bruto_centavos is null or p_bruto_centavos < 0
     or p_taxas_centavos is null or p_taxas_centavos < 0 then
    raise exception 'valor_invalido';
  end if;

  update produtos
     set quantidade = quantidade - 1, atualizado_em = now()
   where id = p_produto_id and user_id = v_user and quantidade > 0
  returning quantidade into v_restante;

  if v_restante is null then
    raise exception 'sem_estoque';
  end if;

  select id into v_anuncio
    from anuncios
   where produto_id = p_produto_id and canal = p_canal
     and user_id = v_user
   limit 1;

  insert into pedidos (user_id, canal, id_externo, anuncio_id, quantidade,
                       bruto_centavos, taxas_centavos, vendido_em)
  values (v_user, p_canal, 'manual-' || gen_random_uuid(), v_anuncio, 1,
          p_bruto_centavos, p_taxas_centavos, now())
  returning id into v_pedido;

  if v_restante = 0 then
    update anuncios set status = 'pausado', atualizado_em = now()
     where id = v_anuncio
       and user_id = v_user;

    perform agendar_pausas(v_user, p_produto_id, v_pedido, v_anuncio);
  end if;

  return v_restante;
end;
$$;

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

  -- Sem estoque, os anúncios precisam de pausa, inclusive o que acabou de chegar.
  if v_estoque = 0 then
    perform agendar_pausas(v_user, p_fica_id);
  end if;

  delete from produtos
   where id = p_sai_id
     and user_id = v_user;

  return v_estoque;
end;
$$;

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
  v_antes integer;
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
    select id, quantidade
      into v_id, v_antes
      from produtos
     where id = p_id
       and user_id = v_user
       and atualizado_em = p_versao
       for update;

    if v_id is null then
      raise exception 'peca_mudou';
    end if;

    update produtos
       set titulo = trim(p_titulo),
           sku = p_sku,
           quantidade = p_quantidade,
           custo_centavos = p_custo_centavos,
           atualizado_em = now()
     where id = v_id
       and user_id = v_user;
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

  -- Só quando a ficha zera a peça. Salvar de novo uma peça já vendida não pede outra pausa.
  if v_antes > 0 and p_quantidade = 0 then
    perform agendar_pausas(v_user, v_id);
  end if;

  return v_id;
end;
$$;


-- 5. O que a rotina do servidor pode fazer -------------------------------------------------------

-- A chave do servidor ignora a RLS. Sem este revoke, os bancos criados antes de 30/10/2026 deixam
-- essa chave também apagar peças, vendas e contas de qualquer vendedor.
revoke all on contas_canal, produtos, anuncios, pedidos, eventos_sync from service_role;
grant select, update on contas_canal, produtos, anuncios to service_role;
grant select, insert, update on pedidos, eventos_sync to service_role;
