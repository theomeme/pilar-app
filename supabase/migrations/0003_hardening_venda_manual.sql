-- Recria registrar_venda_manual com defesas extras.
-- A 0002 já foi mergeada e não pode ser editada (ARQ-002).
-- search_path fixo evita sequestro de objetos; sessão anônima e valores
-- negativos são recusados; anúncios só são lidos/alterados do próprio vendedor.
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

    insert into eventos_sync (user_id, pedido_id, anuncio_id, acao, status)
    select v_user, v_pedido, a.id,
           case when a.canal = 'enjoei' then 'alertar_enjoei' else 'pausar' end,
           case when a.canal = 'enjoei' then 'alerta_manual'::status_sync else 'pendente'::status_sync end
      from anuncios a
     where a.produto_id = p_produto_id
       and a.user_id = v_user
       and a.status = 'ativo'
       and a.id is distinct from v_anuncio;
  end if;

  return v_restante;
end;
$$;
