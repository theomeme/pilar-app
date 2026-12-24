-- Confirma que o vendedor pausou um anúncio à mão no canal (botão "Já pausei").
-- Enquanto a pausa automática não existe, o sino lista os anúncios ativos de
-- peças sem estoque, e esta função tira o anúncio dessa lista.
-- O anúncio e o evento mudam juntos: falha no meio não deixa um anúncio pausado
-- com o evento ainda pendente.
-- Em eventos_sync só status e concluido_em mudam. O resto do registro é histórico.
create or replace function confirmar_pausa_manual(p_anuncio_id uuid) returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_status status_anuncio;
begin
  if v_user is null then
    raise exception 'nao_autenticado';
  end if;

  select status into v_status
    from anuncios
   where id = p_anuncio_id
     and user_id = v_user
     for update;

  if not found then
    raise exception 'anuncio_indisponivel';
  end if;

  update eventos_sync
     set status = 'ok', concluido_em = now()
   where anuncio_id = p_anuncio_id
     and user_id = v_user
     and acao in ('pausar', 'zerar_estoque', 'alertar_enjoei')
     and status in ('pendente', 'alerta_manual');

  -- O aviso também aparece sem evento pendente, por exemplo quando a reimportação
  -- traz o anúncio de volta como ativo. Essa pausa também precisa ficar no log.
  if not found and v_status = 'ativo' then
    insert into eventos_sync (user_id, anuncio_id, acao, status, concluido_em)
    values (v_user, p_anuncio_id, 'pausar', 'ok', now());
  end if;

  -- Só o ativo vira pausado: clique repetido não muda nada e encerrado continua encerrado.
  update anuncios
     set status = 'pausado', atualizado_em = now()
   where id = p_anuncio_id
     and user_id = v_user
     and status = 'ativo';
end;
$$;
