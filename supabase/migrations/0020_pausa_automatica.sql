-- A versão identifica um ciclo do estoque, inclusive depois de juntar peças.
-- A reserva e o vínculo identificam exatamente o trabalho que saiu do banco para o canal.
alter table produtos add column versao_estoque uuid not null default gen_random_uuid();

create function versionar_estoque() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    new.versao_estoque := gen_random_uuid();
  elsif new.quantidade is distinct from old.quantidade then
    new.versao_estoque := gen_random_uuid();
  else
    new.versao_estoque := old.versao_estoque;
  end if;
  return new;
end;
$$;
create trigger produtos_versionar_estoque before insert or update on produtos
  for each row execute function versionar_estoque();

alter table anuncios
  add column versao_vinculo uuid not null default gen_random_uuid(),
  add column status_observado_em timestamptz,
  add column status_observado status_anuncio;

-- A observação só é gravada pelas operações de importação, pausa e confirmação.
revoke insert, update on anuncios from authenticated;
grant insert (id, user_id, produto_id, conta_id, canal, id_externo, url, titulo, preco_centavos,
              status, atualizado_em, foto_url, criado_em, loja_id),
      update (produto_id, conta_id, canal, id_externo, url, titulo, preco_centavos,
              status, atualizado_em, foto_url, criado_em, loja_id) on anuncios to authenticated;

create function versionar_vinculo_anuncio() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if (new.produto_id, new.conta_id, new.canal, new.id_externo, new.loja_id)
     is distinct from (old.produto_id, old.conta_id, old.canal, old.id_externo, old.loja_id) then
    new.versao_vinculo := gen_random_uuid();
    if (new.canal, new.id_externo, new.loja_id) is distinct from (old.canal, old.id_externo, old.loja_id) then
      new.status_observado_em := null;
      new.status_observado := null;
    end if;
  else
    new.versao_vinculo := old.versao_vinculo;
  end if;
  return new;
end;
$$;
create trigger anuncios_versionar_vinculo before update on anuncios
  for each row execute function versionar_vinculo_anuncio();

create type resultado_pausa as enum (
  'pausado_pelo_pilar', 'ja_fora_do_ar', 'confirmado_manualmente', 'obsoleta', 'pausado_apos_reposicao'
);
alter table eventos_sync
  add column versao_estoque uuid,
  add column produto_pausa_id uuid,
  add column versao_vinculo uuid,
  add column conta_pausa_id uuid,
  add column loja_pausa_id text,
  add column item_pausa_id text,
  add column reserva_id uuid,
  add column escrita_iniciada_em timestamptz,
  add column reenviado_em timestamptz,
  add column resultado_pausa resultado_pausa,
  add column status_remoto status_anuncio,
  add column observado_em timestamptz;

create unique index eventos_pausa_aberta_idx on eventos_sync (user_id, anuncio_id, versao_estoque)
  where versao_estoque is not null and acao in ('pausar', 'alertar_enjoei')
    and concluido_em is null and status in ('pendente', 'erro', 'alerta_manual');
create index eventos_pausa_fila_idx on eventos_sync (user_id, conta_pausa_id, proxima_tentativa_em)
  where acao = 'pausar' and status = 'pendente' and concluido_em is null and versao_estoque is not null;
create index eventos_pausa_anuncio_idx on eventos_sync (user_id, anuncio_id, criado_em desc)
  where acao in ('pausar', 'alertar_enjoei', 'zerar_estoque');

revoke insert, update on eventos_sync from authenticated;
revoke update (anuncio_id, status, concluido_em) on eventos_sync from authenticated;

-- Compatibilidade enquanto a versão publicada ainda confirma avisos de venda
-- diretamente. A policy restritiva protege todas as ocorrências de pausa.
grant update (status, concluido_em) on eventos_sync to authenticated;
create policy confirmar_aviso_venda_legado on eventos_sync as restrictive for update to authenticated
  using (status = 'alerta_manual' and acao in ('venda_sem_estoque', 'venda_cancelada'))
  with check (status = 'ok' and concluido_em is not null and acao in ('venda_sem_estoque', 'venda_cancelada'));

-- As operações que precisam gravar a fila já identificam o vendedor com auth.uid().
alter function registrar_venda_manual(uuid, canal, integer, integer) security definer;
alter function registrar_venda_manual(uuid, canal, integer, integer) set search_path = public, pg_temp;
alter function salvar_peca(uuid, timestamptz, text, text, integer, integer, text, integer) security definer;
alter function salvar_peca(uuid, timestamptz, text, text, integer, integer, text, integer) set search_path = public, pg_temp;
alter function juntar_pecas(uuid, uuid, integer, boolean) security definer;
alter function juntar_pecas(uuid, uuid, integer, boolean) set search_path = public, pg_temp;
revoke execute on function registrar_venda_manual(uuid, canal, integer, integer),
  salvar_peca(uuid, timestamptz, text, text, integer, integer, text, integer),
  juntar_pecas(uuid, uuid, integer, boolean) from public, anon, service_role;
grant execute on function registrar_venda_manual(uuid, canal, integer, integer),
  salvar_peca(uuid, timestamptz, text, text, integer, integer, text, integer),
  juntar_pecas(uuid, uuid, integer, boolean) to authenticated;

create or replace function agendar_pausas(
  p_user_id uuid, p_produto_id uuid, p_pedido_id uuid default null, p_exceto uuid default null
) returns void language sql set search_path = public, pg_temp as $$
  with obsoletas as (
    update eventos_sync e set status = 'ok', resultado_pausa = 'obsoleta', concluido_em = clock_timestamp(),
                              reserva_id = null, travado_ate = null
      from anuncios a join produtos p on p.user_id = a.user_id and p.id = a.produto_id
     where e.user_id = p_user_id and a.user_id = p_user_id and p.id = p_produto_id and p.quantidade = 0
       and e.anuncio_id = a.id and e.versao_estoque <> p.versao_estoque
       and e.acao in ('pausar', 'alertar_enjoei') and e.concluido_em is null and e.escrita_iniciada_em is null
  )
  insert into eventos_sync (
    user_id, pedido_id, anuncio_id, acao, status, criado_em, versao_estoque, produto_pausa_id,
    versao_vinculo, conta_pausa_id, loja_pausa_id, item_pausa_id
  )
  select p_user_id, p_pedido_id, a.id,
         case when a.canal = 'enjoei' then 'alertar_enjoei' else 'pausar' end,
         case when a.canal = 'enjoei' then 'alerta_manual'::status_sync else 'pendente'::status_sync end,
         clock_timestamp(), p.versao_estoque, p.id, a.versao_vinculo, a.conta_id, a.loja_id, a.id_externo
    from produtos p
    join anuncios a on a.user_id = p.user_id and a.produto_id = p.id
   where p.user_id = p_user_id and p.id = p_produto_id and p.quantidade = 0
     and a.id is distinct from p_exceto
     and (a.canal = 'mercado_livre' or a.status = 'ativo')
     and not exists (
       select 1 from eventos_sync e
        where e.user_id = p_user_id and e.anuncio_id = a.id and e.versao_estoque = p.versao_estoque
          and e.acao in ('pausar', 'alertar_enjoei') and e.concluido_em is not null
          and e.resultado_pausa is distinct from 'obsoleta'
     )
  on conflict do nothing;
$$;
revoke execute on function agendar_pausas(uuid, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function agendar_pausas(uuid, uuid, uuid, uuid) to service_role;

-- Uma observação ativa posterior à resolução inicia outra ocorrência. O chamador já
-- tem o lock da peça e do anúncio, a mesma ordem usada na confirmação.
create function reconciliar_pausa_ativa(p_user_id uuid, p_anuncio_id uuid) returns void
language sql set search_path = public, pg_temp as $$
  insert into eventos_sync (
    user_id, anuncio_id, acao, status, criado_em, versao_estoque, produto_pausa_id,
    versao_vinculo, conta_pausa_id, loja_pausa_id, item_pausa_id
  )
  select p_user_id, a.id, 'pausar', 'pendente', a.status_observado_em, p.versao_estoque, p.id,
         a.versao_vinculo, a.conta_id, a.loja_id, a.id_externo
    from anuncios a
    join produtos p on p.user_id = a.user_id and p.id = a.produto_id and p.quantidade = 0
    join lateral (
      select coalesce(e.observado_em, e.concluido_em) as resolvido_em
        from eventos_sync e
       where e.user_id = p_user_id and e.anuncio_id = a.id and e.acao = 'pausar'
         and (e.versao_estoque = p.versao_estoque or e.versao_estoque is null)
         and e.status = 'ok' and e.resultado_pausa is distinct from 'obsoleta'
       order by resolvido_em desc nulls last limit 1
    ) anterior on a.status_observado_em > anterior.resolvido_em
   where a.user_id = p_user_id and a.id = p_anuncio_id and a.canal = 'mercado_livre'
     and a.status_observado = 'ativo'
  on conflict do nothing;
$$;
revoke execute on function reconciliar_pausa_ativa(uuid, uuid) from public, anon, authenticated;
grant execute on function reconciliar_pausa_ativa(uuid, uuid) to service_role;

create function confirmar_aviso_venda(p_evento_id uuid) returns void
language sql security definer set search_path = public, pg_temp as $$
  update eventos_sync set status = 'ok', concluido_em = clock_timestamp()
   where id = p_evento_id and user_id = auth.uid() and status = 'alerta_manual'
     and acao in ('venda_sem_estoque', 'venda_cancelada');
$$;
revoke execute on function confirmar_aviso_venda(uuid) from public, anon, service_role;
grant execute on function confirmar_aviso_venda(uuid) to authenticated;

create or replace function confirmar_pausa_manual(p_anuncio_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_anuncio anuncios;
  v_peca produtos;
  v_agora timestamptz;
  v_vinculo_anterior boolean;
begin
  select * into v_anuncio from anuncios where id = p_anuncio_id and user_id = v_user;
  select * into v_peca from produtos where id = v_anuncio.produto_id and user_id = v_user for update;
  select * into v_anuncio
    from anuncios where id = p_anuncio_id and user_id = v_user and produto_id = v_peca.id for update;
  if not found or v_peca.quantidade <> 0 then
    raise exception 'anuncio_indisponivel';
  end if;

  v_agora := clock_timestamp();
  if exists (
    select 1 from eventos_sync
     where user_id = v_user and anuncio_id = p_anuncio_id and concluido_em is null
       and versao_estoque = v_peca.versao_estoque and versao_vinculo = v_anuncio.versao_vinculo
       and escrita_iniciada_em is not null and travado_ate > v_agora
  ) then
    raise exception 'pausa_em_andamento';
  end if;

  update eventos_sync set status = 'ok', concluido_em = v_agora, resultado_pausa = 'obsoleta',
                          reserva_id = null, travado_ate = null
   where anuncio_id = p_anuncio_id and user_id = v_user and versao_estoque = v_peca.versao_estoque
     and versao_vinculo is distinct from v_anuncio.versao_vinculo and concluido_em is null
     and acao in ('pausar', 'alertar_enjoei') and (travado_ate is null or travado_ate <= v_agora);
  v_vinculo_anterior := found;

  update eventos_sync set status = 'ok', concluido_em = v_agora, resultado_pausa = 'confirmado_manualmente',
                          reserva_id = null, travado_ate = null
   where anuncio_id = p_anuncio_id and user_id = v_user
     and acao in ('pausar', 'zerar_estoque', 'alertar_enjoei')
     and status in ('pendente', 'alerta_manual', 'erro') and concluido_em is null
     and (versao_estoque is null or (versao_estoque = v_peca.versao_estoque and versao_vinculo = v_anuncio.versao_vinculo));
  if not found then
    if v_anuncio.status <> 'ativo' and not v_vinculo_anterior then return; end if;
    insert into eventos_sync (
      user_id, anuncio_id, acao, status, concluido_em, versao_estoque, produto_pausa_id,
      versao_vinculo, conta_pausa_id, loja_pausa_id, item_pausa_id, resultado_pausa
    ) values (
      v_user, p_anuncio_id, 'pausar', 'ok', v_agora, v_peca.versao_estoque, v_peca.id,
      v_anuncio.versao_vinculo, v_anuncio.conta_id, v_anuncio.loja_id, v_anuncio.id_externo, 'confirmado_manualmente'
    );
  end if;

  update anuncios
     set status = case when status = 'encerrado' and status_observado = 'encerrado' then status
                       else 'pausado'::status_anuncio end,
         atualizado_em = v_agora, status_observado_em = v_agora,
         status_observado = case when status = 'encerrado' and status_observado = 'encerrado' then status
                                 else 'pausado'::status_anuncio end
   where id = p_anuncio_id and user_id = v_user;
end;
$$;
revoke execute on function confirmar_pausa_manual(uuid) from public, anon, service_role;
grant execute on function confirmar_pausa_manual(uuid) to authenticated;

-- A reserva não segura locks durante HTTP. A conta e o corte são conferidos de
-- novo antes de ler e de escrever. Após um PUT, a leitura pode continuar mesmo
-- se o vendedor desligar a opção ou repuser a peça.
create function reservar_pausas(p_user_id uuid, p_conta_id uuid)
returns table (
  id uuid, reserva_id uuid, versao_estoque uuid, travado_ate timestamptz, tentativas integer,
  item_pausa_id text, loja_pausa_id text, criado_em timestamptz
)
language sql set search_path = public, pg_temp as $$
  with lote as (
    select e.id from eventos_sync e
    join contas_canal c on c.id = p_conta_id and c.user_id = p_user_id and c.canal = 'mercado_livre'
      and c.id_externo = e.loja_pausa_id
    join sincronizacao_conta s on s.conta_id = c.id and s.user_id = p_user_id
    where e.user_id = p_user_id and e.conta_pausa_id = p_conta_id and e.acao = 'pausar'
      and e.versao_estoque is not null and e.concluido_em is null and e.status = 'pendente'
      and e.proxima_tentativa_em <= clock_timestamp()
      and (e.travado_ate is null or e.travado_ate <= clock_timestamp())
      and (e.escrita_iniciada_em is not null
           or (s.pausa_ativa and coalesce(e.reenviado_em, e.criado_em) >= s.pausa_desde))
    order by e.proxima_tentativa_em, e.criado_em, e.id
    limit 3
    for update of e skip locked
  )
  update eventos_sync e set reserva_id = gen_random_uuid(), travado_ate = clock_timestamp() + interval '60 seconds'
    from lote where e.id = lote.id and e.user_id = p_user_id
  returning e.id, e.reserva_id, e.versao_estoque, e.travado_ate, e.tentativas,
            e.item_pausa_id, e.loja_pausa_id, e.criado_em;
$$;

create function contas_com_pausas_em_verificacao(p_user_id uuid default null)
returns table (conta_id uuid, user_id uuid)
language sql set search_path = public, pg_temp as $$
  select s.conta_id, s.user_id
    from sincronizacao_conta s
    join contas_canal c on c.id = s.conta_id and c.user_id = s.user_id
   where not s.pausa_ativa and (p_user_id is null or s.user_id = p_user_id) and c.canal = 'mercado_livre'
     and exists (
       select 1 from eventos_sync e
        where e.user_id = s.user_id and e.conta_pausa_id = s.conta_id and e.loja_pausa_id = c.id_externo
          and e.acao = 'pausar' and e.status = 'pendente' and e.concluido_em is null
          and e.escrita_iniciada_em is not null and e.proxima_tentativa_em <= clock_timestamp()
     );
$$;

create function conferir_reserva_pausa(
  p_user_id uuid, p_conta_id uuid, p_evento_id uuid, p_reserva_id uuid, p_versao uuid,
  p_etapa text
) returns table (decisao text, observado_em timestamptz)
language plpgsql set search_path = public, pg_temp as $$
declare
  v_evento eventos_sync;
  v_anuncio anuncios;
  v_peca produtos;
  v_agora timestamptz;
  v_ativa boolean;
  v_estoque_mudou boolean;
begin
  select * into v_evento from eventos_sync where id = p_evento_id and user_id = p_user_id;
  select * into v_peca from produtos where id = v_evento.produto_pausa_id and user_id = p_user_id for update;
  select * into v_anuncio from anuncios where id = v_evento.anuncio_id and user_id = p_user_id for update;
  select * into v_evento from eventos_sync
   where id = p_evento_id and user_id = p_user_id and conta_pausa_id = p_conta_id
     and versao_estoque = p_versao and reserva_id = p_reserva_id and concluido_em is null
     and acao = 'pausar' and status = 'pendente' for update;

  v_agora := clock_timestamp();
  if not found or v_evento.travado_ate <= v_agora then return; end if;

  if v_anuncio.versao_vinculo is distinct from v_evento.versao_vinculo
     or v_anuncio.produto_id is distinct from v_peca.id
     or v_anuncio.canal <> 'mercado_livre' then
    return query select 'obsoleta', v_agora;
    return;
  end if;
  v_estoque_mudou := v_peca.versao_estoque is distinct from p_versao or v_peca.quantidade <> 0;
  if v_estoque_mudou and (p_etapa = 'escrever' or v_evento.escrita_iniciada_em is null) then
    return query select 'obsoleta', v_agora;
    return;
  end if;

  if v_anuncio.loja_id is null or v_anuncio.id_externo is null
     or v_anuncio.loja_id is distinct from v_evento.loja_pausa_id
     or v_anuncio.id_externo is distinct from v_evento.item_pausa_id
     or v_anuncio.conta_id is distinct from p_conta_id
     or not exists (select 1 from contas_canal c where c.user_id = p_user_id and c.id = p_conta_id
                     and c.canal = 'mercado_livre' and c.id_externo = v_anuncio.loja_id) then
    return query select 'reconectar', v_agora;
    return;
  end if;

  select s.pausa_ativa and coalesce(v_evento.reenviado_em, v_evento.criado_em) >= s.pausa_desde into v_ativa
    from sincronizacao_conta s where s.user_id = p_user_id and s.conta_id = p_conta_id;
  if v_ativa is not true and (p_etapa = 'escrever' or v_evento.escrita_iniciada_em is null) then
    return query select 'manual', v_agora;
    return;
  end if;

  update eventos_sync set
    tentativas = tentativas + case when p_etapa = 'consultar' then 1 else 0 end,
    escrita_iniciada_em = case when p_etapa = 'escrever' then v_agora else escrita_iniciada_em end
   where id = p_evento_id and user_id = p_user_id;
  return query select 'prosseguir', v_agora;
end;
$$;

create function finalizar_reserva_pausa(
  p_user_id uuid, p_conta_id uuid, p_evento_id uuid, p_reserva_id uuid, p_versao uuid,
  p_resultado resultado_pausa default null, p_status_remoto status_anuncio default null,
  p_observado_em timestamptz default null, p_erro text default null, p_tentar_em timestamptz default null
) returns boolean
language plpgsql set search_path = public, pg_temp as $$
declare
  v_evento eventos_sync;
  v_anuncio anuncios;
  v_peca produtos;
  v_agora timestamptz;
  v_mesmo_vinculo boolean;
begin
  select * into v_evento from eventos_sync where id = p_evento_id and user_id = p_user_id;
  select * into v_peca from produtos where id = v_evento.produto_pausa_id and user_id = p_user_id for update;
  select * into v_anuncio from anuncios where id = v_evento.anuncio_id and user_id = p_user_id for update;
  select * into v_evento from eventos_sync
   where id = p_evento_id and user_id = p_user_id and conta_pausa_id = p_conta_id
     and versao_estoque = p_versao and reserva_id = p_reserva_id and concluido_em is null
     and acao = 'pausar' and status = 'pendente' for update;

  v_agora := clock_timestamp();
  if not found or v_evento.travado_ate <= v_agora then return false; end if;

  v_mesmo_vinculo := v_anuncio.versao_vinculo is not distinct from v_evento.versao_vinculo
    and v_anuncio.produto_id is not distinct from v_peca.id;
  if not v_mesmo_vinculo and p_status_remoto is null then
    p_resultado := 'obsoleta';
  end if;
  if v_peca.versao_estoque is distinct from p_versao then
    if p_status_remoto = 'pausado' and v_evento.escrita_iniciada_em is not null then
      p_resultado := 'pausado_apos_reposicao';
    elsif v_evento.escrita_iniciada_em is null then
      p_resultado := 'obsoleta';
    end if;
  end if;

  if v_mesmo_vinculo and p_status_remoto in ('pausado', 'encerrado')
     and (v_evento.escrita_iniciada_em is not null or p_resultado <> 'obsoleta')
     and (v_anuncio.status_observado_em is null or p_observado_em >= v_anuncio.status_observado_em) then
    update anuncios set status = p_status_remoto, status_observado = p_status_remoto,
                        status_observado_em = p_observado_em, atualizado_em = v_agora
     where id = v_anuncio.id and user_id = p_user_id;
  end if;

  update eventos_sync set
    reserva_id = null, travado_ate = null, resultado_pausa = p_resultado,
    status_remoto = p_status_remoto, observado_em = p_observado_em, erro = p_erro,
    status = case when p_resultado is not null then 'ok'::status_sync
                  when p_tentar_em is not null then 'pendente'::status_sync
                  when p_erro = 'manual' then 'alerta_manual'::status_sync else 'erro'::status_sync end,
    concluido_em = case when p_resultado is not null then v_agora end,
    proxima_tentativa_em = coalesce(p_tentar_em, proxima_tentativa_em)
   where id = p_evento_id and user_id = p_user_id;

  if v_mesmo_vinculo and p_resultado in ('pausado_pelo_pilar', 'ja_fora_do_ar', 'pausado_apos_reposicao') then
    perform reconciliar_pausa_ativa(p_user_id, v_anuncio.id);
  end if;
  return true;
end;
$$;

revoke execute on function reservar_pausas(uuid, uuid), contas_com_pausas_em_verificacao(uuid),
  conferir_reserva_pausa(uuid, uuid, uuid, uuid, uuid, text),
  finalizar_reserva_pausa(uuid, uuid, uuid, uuid, uuid, resultado_pausa, status_anuncio, timestamptz, text, timestamptz)
  from public, anon, authenticated;
grant execute on function reservar_pausas(uuid, uuid), contas_com_pausas_em_verificacao(uuid),
  conferir_reserva_pausa(uuid, uuid, uuid, uuid, uuid, text),
  finalizar_reserva_pausa(uuid, uuid, uuid, uuid, uuid, resultado_pausa, status_anuncio, timestamptz, text, timestamptz)
  to service_role;

-- Reenvio explícito depois de resolver o acesso. Preserva o histórico, e o novo
-- corte só vale para a ocorrência que o vendedor pediu para tentar de novo.
create function reenviar_pausa(p_anuncio_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_anuncio anuncios;
  v_peca produtos;
  v_evento eventos_sync;
  v_agora timestamptz := clock_timestamp();
begin
  select * into v_anuncio from anuncios where user_id = v_user and id = p_anuncio_id;
  select * into v_peca from produtos where user_id = v_user and id = v_anuncio.produto_id for update;
  select * into v_anuncio from anuncios where user_id = v_user and id = p_anuncio_id
    and produto_id = v_peca.id and canal = 'mercado_livre' for update;
  if not found or v_peca.quantidade <> 0 then raise exception 'anuncio_indisponivel'; end if;

  if not exists (
    select 1 from contas_canal c join sincronizacao_conta s on s.conta_id = c.id and s.user_id = v_user
     where c.id = v_anuncio.conta_id and c.user_id = v_user and c.canal = 'mercado_livre'
       and c.id_externo = v_anuncio.loja_id and s.pausa_ativa and s.pausa_desde <= v_agora
  ) then raise exception 'pausa_desligada'; end if;

  select * into v_evento from eventos_sync
   where user_id = v_user and anuncio_id = p_anuncio_id and versao_estoque = v_peca.versao_estoque
     and loja_pausa_id = v_anuncio.loja_id and item_pausa_id = v_anuncio.id_externo
     and acao = 'pausar' and concluido_em is null and status in ('pendente', 'erro', 'alerta_manual')
   for update;
  if not found or v_evento.travado_ate > v_agora then raise exception 'pausa_indisponivel'; end if;

  update eventos_sync set status = 'ok', concluido_em = v_agora, resultado_pausa = 'obsoleta',
    reserva_id = null, travado_ate = null
   where user_id = v_user and id = v_evento.id;

  insert into eventos_sync (
    user_id, pedido_id, anuncio_id, acao, status, criado_em, versao_estoque, produto_pausa_id,
    versao_vinculo, conta_pausa_id, loja_pausa_id, item_pausa_id, reenviado_em
  ) values (
    v_user, v_evento.pedido_id, p_anuncio_id, 'pausar', 'pendente', v_agora, v_peca.versao_estoque,
    v_peca.id, v_anuncio.versao_vinculo, v_anuncio.conta_id, v_anuncio.loja_id, v_anuncio.id_externo, v_agora
  );
end;
$$;
revoke execute on function reenviar_pausa(uuid) from public, anon, service_role;
grant execute on function reenviar_pausa(uuid) to authenticated;

-- A importação passa a informar o status bruto e quando começou a leitura do
-- item. Uma resposta atrasada não sobrescreve uma observação ou confirmação nova.
drop function importar_anuncio_mercado_livre(uuid, text, text, text, integer, integer, status_anuncio, text);
create function importar_anuncio_mercado_livre(
  p_conta_id uuid, p_id_externo text, p_url text, p_titulo text, p_preco_centavos integer,
  p_quantidade integer, p_status status_anuncio, p_foto_url text default null,
  p_status_bruto text default null, p_observado_em timestamptz default null, p_loja_id text default null
) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_anuncio anuncios;
  v_produto uuid;
  v_loja text;
  v_observado status_anuncio;
  v_tem_observacao boolean;
begin
  if v_user is null then raise exception 'nao_autenticado'; end if;

  if p_conta_id is null or p_id_externo is null or length(trim(p_id_externo)) = 0
     or p_titulo is null or length(trim(p_titulo)) = 0
     or p_quantidade is null or p_quantidade < 0 or p_status is null or p_preco_centavos < 0 then
    raise exception 'anuncio_invalido';
  end if;

  select id_externo into v_loja from contas_canal
   where id = p_conta_id and user_id = v_user and canal = 'mercado_livre' for share;
  if not found or (p_observado_em is not null and p_loja_id is distinct from v_loja) then
    raise exception 'conta_invalida';
  end if;

  v_tem_observacao := p_status_bruto is not null and p_observado_em <= clock_timestamp();
  if v_tem_observacao then
    v_observado := case p_status_bruto when 'active' then 'ativo'::status_anuncio
                         when 'paused' then 'pausado' when 'closed' then 'encerrado' end;
  end if;

  select * into v_anuncio from anuncios
   where user_id = v_user and canal = 'mercado_livre' and id_externo = p_id_externo;
  if found then
    v_produto := v_anuncio.produto_id;
    perform 1 from produtos where id = v_produto and user_id = v_user for update;
    select * into v_anuncio from anuncios where id = v_anuncio.id and user_id = v_user
      and canal = 'mercado_livre' and id_externo = p_id_externo and produto_id is not distinct from v_produto for update;
    if not found then raise exception 'anuncio_mudou'; end if;
    if v_anuncio.loja_id is not null and v_anuncio.loja_id is distinct from v_loja then
      raise exception 'conta_invalida';
    end if;

    update anuncios set conta_id = p_conta_id, loja_id = coalesce(v_loja, loja_id), url = p_url,
           titulo = trim(p_titulo), preco_centavos = p_preco_centavos,
           foto_url = coalesce(p_foto_url, foto_url), atualizado_em = clock_timestamp(),
           status = case when p_observado_em is null and status_observado_em is null then p_status
                         when v_observado is not null and (status_observado_em is null or p_observado_em > status_observado_em)
                           then v_observado else status end,
           status_observado_em = case when v_tem_observacao and
                  (status_observado_em is null or p_observado_em > status_observado_em)
                  then p_observado_em else status_observado_em end,
           status_observado = case when v_tem_observacao and
                  (status_observado_em is null or p_observado_em > status_observado_em)
                  then v_observado else status_observado end
     where id = v_anuncio.id and user_id = v_user;
    if v_observado = 'ativo' and (v_anuncio.status_observado_em is null or p_observado_em > v_anuncio.status_observado_em) then
      perform reconciliar_pausa_ativa(v_user, v_anuncio.id);
    end if;
    return 'atualizado';
  end if;

  if p_status = 'encerrado' then return 'ignorado'; end if;
  insert into produtos (user_id, titulo, quantidade, custo_centavos)
  values (v_user, trim(p_titulo), p_quantidade, 0) returning id into v_produto;

  insert into anuncios (
    user_id, produto_id, conta_id, canal, id_externo, url, titulo, preco_centavos,
    status, foto_url, loja_id, status_observado_em, status_observado
  ) values (
    v_user, v_produto, p_conta_id, 'mercado_livre', trim(p_id_externo), p_url, trim(p_titulo),
    p_preco_centavos, p_status, p_foto_url, v_loja,
    case when v_tem_observacao then p_observado_em end, v_observado
  );
  return 'criado';
end;
$$;
revoke execute on function importar_anuncio_mercado_livre(
  uuid, text, text, text, integer, integer, status_anuncio, text, text, timestamptz, text
) from public, anon, service_role;
grant execute on function importar_anuncio_mercado_livre(
  uuid, text, text, text, integer, integer, status_anuncio, text, text, timestamptz, text
) to authenticated;

-- A ficha distingue o andamento do evento, o status local e a origem da confirmação.
create function situacao_pausa_peca(p_produto_id uuid)
returns table (
  anuncio_id uuid, resultado resultado_pausa, erro text, pendente boolean, automatica boolean, reenviavel boolean
)
language sql stable set search_path = public, pg_temp as $$
  select a.id, e.resultado_pausa,
         case when a.canal = 'mercado_livre' and c.id is null then 'reconectar' else e.erro end,
         p.quantidade = 0 and coalesce(e.concluido_em is null and e.status in ('pendente', 'erro', 'alerta_manual'), a.status = 'ativo'),
         coalesce(p.quantidade = 0 and e.status = 'pendente' and e.versao_estoque is not null
              and e.versao_vinculo = a.versao_vinculo and c.id is not null
              and s.pausa_ativa and coalesce(e.reenviado_em, e.criado_em) >= s.pausa_desde, false),
         coalesce(p.quantidade = 0 and e.concluido_em is null and e.versao_estoque = p.versao_estoque
              and e.loja_pausa_id = a.loja_id and e.item_pausa_id = a.id_externo
              and c.id is not null and s.pausa_ativa and (e.travado_ate is null or e.travado_ate <= now()), false)
    from produtos p
    join anuncios a on a.user_id = p.user_id and a.produto_id = p.id
    left join contas_canal c on c.user_id = a.user_id and c.id = a.conta_id and c.id_externo = a.loja_id
    left join sincronizacao_conta s on s.user_id = a.user_id and s.conta_id = c.id
    left join lateral (
      select e.* from eventos_sync e
       where e.user_id = a.user_id and e.anuncio_id = a.id
         and e.acao in ('pausar', 'alertar_enjoei', 'zerar_estoque')
         and e.resultado_pausa is distinct from 'obsoleta'
         and (e.concluido_em is null or (a.status <> 'ativo'
           and (e.versao_vinculo is null or e.versao_vinculo = a.versao_vinculo)))
         and ((p.quantidade = 0 and (e.versao_estoque = p.versao_estoque or e.versao_estoque is null))
             or (p.quantidade > 0 and e.resultado_pausa = 'pausado_apos_reposicao' and e.versao_vinculo = a.versao_vinculo
                 and a.status = 'pausado'))
       order by (e.versao_estoque is not null) desc, e.criado_em desc, e.id desc limit 1
    ) e on true
   where p.user_id = auth.uid() and p.id = p_produto_id;
$$;
revoke execute on function situacao_pausa_peca(uuid) from public, anon, service_role;
grant execute on function situacao_pausa_peca(uuid) to authenticated;
