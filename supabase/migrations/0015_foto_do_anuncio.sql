-- Guarda a foto de capa de cada anúncio importado do Mercado Livre, para a lista mostrar a
-- peça em vez de um ícone igual para todas.
-- É só o endereço da miniatura no Mercado Livre; a imagem não passa pelo Pilar. Anúncio do
-- Enjoei fica sem foto, porque não há API para buscar.
alter table anuncios add column foto_url text;

-- A função ganha p_foto_url. A antiga sai antes, porque duas funções com o mesmo nome
-- deixariam a chamada ambígua. Com o valor padrão, a versão do app que ainda não manda a
-- foto continua importando enquanto a nova não está no ar.
drop function importar_anuncio_mercado_livre(uuid, text, text, text, integer, integer, status_anuncio);

create function importar_anuncio_mercado_livre(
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
    -- Sem foto na resposta, a que já estava gravada continua.
    update anuncios
       set conta_id = p_conta_id,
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
    user_id, produto_id, conta_id, canal, id_externo, url, titulo, preco_centavos, status, foto_url
  ) values (
    v_user, v_produto, p_conta_id, 'mercado_livre', trim(p_id_externo), p_url,
    trim(p_titulo), p_preco_centavos, p_status, p_foto_url
  );

  return 'criado';
end;
$$;

grant execute on function importar_anuncio_mercado_livre(
  uuid, text, text, text, integer, integer, status_anuncio, text
) to authenticated;
