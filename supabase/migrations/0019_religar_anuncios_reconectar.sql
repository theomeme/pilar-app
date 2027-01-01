-- Religa os anúncios do Mercado Livre quando o vendedor reconecta a mesma loja
-- ou troca de loja na mesma conta.
--
-- Desconectar apaga contas_canal e zera anuncios.conta_id. Os anúncios e as peças ficam.
-- Sem a conta, Canais conta por conta_id e mostra zero, mesmo com os anúncios ainda no
-- catálogo. A baixa da venda continua achando o anúncio pelo vendedor e pelo MLB.
--
-- Conectar outra loja sem desconectar atualiza a mesma linha de contas_canal. Sem soltar
-- os anúncios da loja antiga, eles continuam ligados à conta, agora com a loja nova.
--
-- anuncios.loja_id guarda o id da loja no Mercado Livre. Sem isso, depois de desconectar
-- ou trocar de loja não dá para saber de quem era o anúncio. Religa só o mesmo vendedor
-- e a mesma loja. Outro vendedor com o mesmo id de loja não herda esses anúncios.
--
-- A pausa automática estava prevista para esta migration. Este arquivo usa o 0019.
--
-- Pode rodar de novo: coluna, funções, gatilhos e o preenchimento da loja não duplicam nada.

-- 1. A loja de cada anúncio ----------------------------------------------------------------------

alter table anuncios
  add column if not exists loja_id text; -- id da loja no Mercado Livre; nulo no Enjoei e no anúncio ainda sem loja

comment on column anuncios.loja_id is
  'Id da loja no Mercado Livre. Sobrevive ao desconectar e à troca de loja, para religar o anúncio se a mesma loja voltar.';

-- Os anúncios ainda ligados à conta herdam a loja dela.
update anuncios a
   set loja_id = c.id_externo
  from contas_canal c
 where a.conta_id = c.id
   and a.user_id = c.user_id
   and a.canal = 'mercado_livre'
   and c.canal = 'mercado_livre'
   and c.id_externo is not null
   and a.loja_id is null;


-- 2. Guardar a loja antes de desconectar ---------------------------------------------------------

-- O ON DELETE SET NULL limpa conta_id. A loja precisa estar no anúncio antes disso.
-- security definer: o gatilho grava anuncios em nome do vendedor, e o filtro é o user_id da conta.
create or replace function guardar_loja_dos_anuncios() returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.canal = 'mercado_livre' and old.id_externo is not null then
    update anuncios
       set loja_id = old.id_externo
     where user_id = old.user_id
       and conta_id = old.id
       and canal = 'mercado_livre';
  end if;
  return old;
end;
$$;

revoke execute on function guardar_loja_dos_anuncios() from public, anon, authenticated;

drop trigger if exists contas_canal_guardar_loja on contas_canal;
create trigger contas_canal_guardar_loja
  before delete on contas_canal
  for each row
  execute function guardar_loja_dos_anuncios();


-- 3. Religar ao conectar a mesma loja ------------------------------------------------------------

-- Só anúncio sem conta, do mesmo vendedor e da mesma loja. Anúncio já ligado não muda.
-- Sem loja_id (desconectado antes desta migration) o anúncio espera a próxima importação.
create or replace function religar_anuncios_da_loja() returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.canal = 'mercado_livre' and new.id_externo is not null then
    update anuncios
       set conta_id = new.id
     where user_id = new.user_id
       and canal = 'mercado_livre'
       and loja_id = new.id_externo
       and conta_id is null;
  end if;
  return null;
end;
$$;

revoke execute on function religar_anuncios_da_loja() from public, anon, authenticated;

drop trigger if exists contas_canal_religar_anuncios on contas_canal;
create trigger contas_canal_religar_anuncios
  after insert on contas_canal
  for each row
  execute function religar_anuncios_da_loja();


-- 4. Trocar de loja na mesma conta ---------------------------------------------------------------

-- gravarContaMercadoLivre atualiza a linha quando o vendedor já está conectado. O insert
-- acima não roda. Antes de soltar, o anúncio ainda ligado e sem loja herda a loja antiga:
-- senão a troca deixaria o anúncio da loja anterior preso à conta nova.
create or replace function trocar_loja_dos_anuncios() returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.canal = 'mercado_livre' then
    if old.id_externo is not null then
      update anuncios
         set loja_id = old.id_externo
       where user_id = new.user_id
         and conta_id = new.id
         and canal = 'mercado_livre'
         and loja_id is null;

      update anuncios
         set conta_id = null
       where user_id = new.user_id
         and conta_id = new.id
         and canal = 'mercado_livre'
         and loja_id = old.id_externo;
    end if;

    if new.id_externo is not null then
      update anuncios
         set conta_id = new.id
       where user_id = new.user_id
         and canal = 'mercado_livre'
         and loja_id = new.id_externo
         and conta_id is null;
    end if;
  end if;
  return null;
end;
$$;

revoke execute on function trocar_loja_dos_anuncios() from public, anon, authenticated;

drop trigger if exists contas_canal_trocar_loja_anuncios on contas_canal;
create trigger contas_canal_trocar_loja_anuncios
  after update of id_externo on contas_canal
  for each row
  when (old.id_externo is distinct from new.id_externo)
  execute function trocar_loja_dos_anuncios();


-- 5. A importação também grava a loja ------------------------------------------------------------

create or replace function importar_anuncio_mercado_livre(
  p_conta_id uuid,
  p_id_externo text,
  p_url text,
  p_titulo text,
  p_preco_centavos integer,
  p_quantidade integer,
  p_status status_anuncio,
  p_foto_url text default null
) returns text
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_anuncio uuid;
  v_produto uuid;
  v_loja text;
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

  select id_externo
    into v_loja
    from contas_canal
   where id = p_conta_id
     and user_id = v_user
     and canal = 'mercado_livre';

  if not found then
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
    -- Sem foto na resposta, a que já estava gravada continua.
    update anuncios
       set conta_id = p_conta_id,
           loja_id = coalesce(v_loja, loja_id),
           url = p_url,
           titulo = trim(p_titulo),
           preco_centavos = p_preco_centavos,
           status = p_status,
           foto_url = coalesce(p_foto_url, foto_url),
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
    user_id, produto_id, conta_id, canal, id_externo, url, titulo, preco_centavos, status, foto_url, loja_id
  ) values (
    v_user, v_produto, p_conta_id, 'mercado_livre', trim(p_id_externo), p_url,
    trim(p_titulo), p_preco_centavos, p_status, p_foto_url, v_loja
  );

  return 'criado';
end;
$$;

revoke execute on function importar_anuncio_mercado_livre(
  uuid, text, text, text, integer, integer, status_anuncio, text
) from public, anon;
grant execute on function importar_anuncio_mercado_livre(
  uuid, text, text, text, integer, integer, status_anuncio, text
) to authenticated;
