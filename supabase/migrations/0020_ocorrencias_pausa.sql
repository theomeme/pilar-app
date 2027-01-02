-- O ciclo muda só quando o estoque zera. Editar a ficha não antecipa alertas antigos.
alter table produtos add column sem_estoque_desde timestamptz;
update produtos set sem_estoque_desde = '-infinity' where quantidade = 0;

create function marcar_ciclo_de_estoque() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.quantidade > 0 then
    new.sem_estoque_desde := null;
  elsif tg_op = 'INSERT' or old.quantidade > 0 then
    new.sem_estoque_desde := clock_timestamp();
  else
    new.sem_estoque_desde := old.sem_estoque_desde;
  end if;
  return new;
end;
$$;
create trigger produtos_ciclo_de_estoque before insert or update on produtos
for each row execute function marcar_ciclo_de_estoque();

alter table eventos_sync
  add column pausa_produto_id uuid,
  add column pausa_ciclo timestamptz,
  add column pausa_loja_id text,
  add column pausa_item text,
  add column pausa_resultado text check (pausa_resultado in ('manual', 'pausado', 'fora_do_ar', 'estoque_reposto')),
  add column pausa_solicitada_em timestamptz,
  add column pausa_reserva uuid,
  add column pausa_origem_id uuid,
  add column pausa_conta_em timestamptz;

alter table anuncios add column status_canal_em timestamptz;
alter table eventos_sync add constraint eventos_sync_user_id_id_key unique (user_id, id);

-- Antes do worker, os resultados já concluídos eram declarações manuais.
update eventos_sync e set pausa_produto_id = a.produto_id, pausa_ciclo = p.sem_estoque_desde,
       pausa_loja_id = a.loja_id, pausa_item = a.id_externo,
       pausa_resultado = case when e.status = 'ok' then 'manual' end
  from anuncios a join produtos p on (p.user_id, p.id) = (a.user_id, a.produto_id)
 where (e.user_id, e.anuncio_id) = (a.user_id, a.id)
   and e.acao in ('pausar', 'alertar_enjoei', 'zerar_estoque');

create index eventos_ocorrencia_pausa on eventos_sync (user_id, anuncio_id, criado_em desc, id desc)
where pausa_produto_id is not null and acao in ('pausar', 'alertar_enjoei', 'zerar_estoque');

-- O vendedor continua lendo o histórico e confirmando avisos de venda. A evidência da
-- pausa, os prazos e a reserva só são escritos pelas rotinas que os validam.
create function proteger_ocorrencia_pausa() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if current_user = 'authenticated' and (
    new.pausa_produto_id is not null or new.pausa_ciclo is not null or new.pausa_loja_id is not null
    or new.pausa_item is not null or new.pausa_resultado is not null or new.pausa_reserva is not null
    or new.pausa_solicitada_em is not null or new.pausa_origem_id is not null or new.pausa_conta_em is not null
  ) and (tg_op = 'INSERT' or new.status is distinct from old.status
    or new.concluido_em is distinct from old.concluido_em) then
    raise exception 'ocorrencia_protegida';
  end if;
  return new;
end;
$$;
create trigger eventos_proteger_pausa before insert or update on eventos_sync
for each row execute function proteger_ocorrencia_pausa();

revoke insert on eventos_sync from authenticated;
grant insert (user_id, pedido_id, anuncio_id, acao, status, concluido_em) on eventos_sync to authenticated;

-- Uma ocorrência por anúncio e ciclo enquanto o risco permanece. Quem chama já
-- travou a peça; a confirmação, a importação e a fila usam a mesma ordem de locks.
create function abrir_ocorrencia_pausa(p_anuncio anuncios, p_peca produtos, p_pedido uuid default null)
returns uuid language sql set search_path = public, pg_temp as $$
  insert into eventos_sync (
    user_id, pedido_id, anuncio_id, acao, status, pausa_produto_id, pausa_ciclo, pausa_loja_id, pausa_item, criado_em
  ) values (
    p_anuncio.user_id, p_pedido, p_anuncio.id,
    case when p_anuncio.canal = 'enjoei' then 'alertar_enjoei' else 'pausar' end,
    case when p_anuncio.canal = 'enjoei' then 'alerta_manual'::status_sync else 'pendente'::status_sync end,
    p_peca.id, p_peca.sem_estoque_desde, p_anuncio.loja_id, p_anuncio.id_externo, clock_timestamp()
  ) returning id;
$$;
revoke execute on function abrir_ocorrencia_pausa(anuncios, produtos, uuid) from public, anon, authenticated;

create or replace function agendar_pausas(
  p_user_id uuid, p_produto_id uuid, p_pedido_id uuid default null, p_exceto uuid default null
) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_peca produtos;
  v_anuncio anuncios;
  v_anterior uuid;
begin
  if auth.uid() is distinct from p_user_id and coalesce(nullif(current_setting('role', true), ''), '') <> 'service_role' then
    return;
  end if;
  select * into v_peca from produtos where user_id = p_user_id and id = p_produto_id and quantidade = 0 for update;
  if not found then return; end if;
  for v_anuncio in select * from anuncios a
    where a.user_id = p_user_id and a.produto_id = p_produto_id and a.id is distinct from p_exceto
      and (a.canal = 'mercado_livre' or a.status = 'ativo')
      and not exists (
        select from eventos_sync e where (e.user_id, e.anuncio_id, e.pausa_produto_id, e.pausa_ciclo)
          = (a.user_id, a.id, v_peca.id, v_peca.sem_estoque_desde)
          and e.acao in ('pausar', 'alertar_enjoei', 'zerar_estoque')
          and e.pausa_loja_id is not distinct from a.loja_id and e.pausa_item is not distinct from a.id_externo
      )
    order by a.id for update
  loop
    -- Juntar duas peças sem estoque conserva o trabalho do mesmo anúncio.
    select e.id into v_anterior from eventos_sync e
     join produtos origem on (origem.user_id, origem.id, origem.sem_estoque_desde) = (e.user_id, e.pausa_produto_id, e.pausa_ciclo)
     where e.user_id = p_user_id and e.anuncio_id = v_anuncio.id and origem.id <> v_peca.id
       and e.acao in ('pausar', 'alertar_enjoei', 'zerar_estoque') and e.status in ('pendente', 'alerta_manual', 'erro')
       and e.pausa_loja_id is not distinct from v_anuncio.loja_id and e.pausa_item is not distinct from v_anuncio.id_externo
     order by e.criado_em desc, e.id desc limit 1;
    if v_anterior is null then
      perform abrir_ocorrencia_pausa(v_anuncio, v_peca, p_pedido_id);
    else
      update eventos_sync set pausa_produto_id = v_peca.id, pausa_ciclo = v_peca.sem_estoque_desde
       where user_id = p_user_id and id = v_anterior;
    end if;
  end loop;
end;
$$;

create view ocorrencias_pausa with (security_invoker = true) as
select a.user_id, a.id as anuncio_id, p.id as peca_id, p.titulo, p.quantidade, p.sem_estoque_desde,
       a.canal, a.url, a.status as status_anuncio, a.status_canal_em, a.criado_em as anuncio_criado_em,
       e.id as evento_id, e.status, e.criado_em, e.concluido_em, e.erro, e.pausa_resultado, e.pausa_solicitada_em,
       coalesce(e.pausa_reserva is not null and e.travado_ate > now(), false) as reservada,
       coalesce(c.atualizada_em > e.pausa_conta_em, false) as reconectada,
       coalesce(c.id is not null and c.access_token_cifrado is not null and c.refresh_token_cifrado is not null, false) as conectada,
       coalesce(s.pausa_ativa and e.status <> 'alerta_manual' and coalesce(e.pausa_solicitada_em, e.criado_em) >= s.pausa_desde, false) as elegivel,
       coalesce(s.pausa_ativa and a.id_externo ~ '^MLB[0-9]+$' and a.loja_id is not null, false) as ligada
  from anuncios a join produtos p on (a.user_id, a.produto_id) = (p.user_id, p.id)
  left join contas_canal c on (c.user_id, c.id, c.id_externo) = (a.user_id, a.conta_id, a.loja_id)
  left join sincronizacao_conta s on (s.user_id, s.conta_id) = (c.user_id, c.id)
  left join lateral (
    select e.* from eventos_sync e
     where (e.user_id, e.anuncio_id, e.pausa_produto_id) = (a.user_id, a.id, p.id)
       and e.acao in ('pausar', 'alertar_enjoei', 'zerar_estoque')
       and (p.quantidade > 0 or e.pausa_ciclo = p.sem_estoque_desde)
       and e.pausa_loja_id is not distinct from a.loja_id and e.pausa_item is not distinct from a.id_externo
     order by e.criado_em desc, e.id desc limit 1
  ) e on true;

revoke all on ocorrencias_pausa from anon, authenticated, service_role;
grant select on ocorrencias_pausa to authenticated, service_role;

create function situacoes_pausa(p_automatica boolean, p_user_id uuid, p_peca_id uuid default null)
returns table (
  user_id uuid, anuncio_id uuid, peca_id uuid, titulo text, canal canal, url text, evento_id uuid,
  estado text, motivo text, data timestamptz, acao boolean, informar boolean, tentar boolean,
  confirmar_loja boolean, reconectar boolean, ainda_ativo boolean, risco_desde timestamptz, criado_em timestamptz
)
language sql stable set search_path = public, pg_temp as $$
  select o.user_id, o.anuncio_id, o.peca_id, o.titulo, o.canal, o.url, o.evento_id,
         x.estado, x.motivo, coalesce(o.concluido_em, o.criado_em, o.sem_estoque_desde),
         x.estado in ('manual', 'conferir'),
         not o.reservada and (x.estado = 'manual' or (x.estado = 'conferir' and o.status is distinct from 'pendente')),
         x.estado in ('manual', 'conferir') and p_automatica and o.ligada and o.conectada and not o.reservada and o.evento_id is not null and o.erro is distinct from 'outro_titular'
           and (o.erro is distinct from 'reconectar' or o.reconectada)
           and (not o.elegivel or (o.status = 'pendente' and o.pausa_solicitada_em is null)
                or (o.status = 'erro' and o.erro in ('temporario', 'limite', 'sem_confirmacao', 'reconectar'))),
         not o.elegivel, o.canal = 'mercado_livre' and (not o.conectada or (o.erro = 'reconectar' and not o.reconectada)),
         x.estado = 'conferir' and o.status_anuncio = 'ativo' and coalesce(o.status_canal_em >= now() - interval '10 minutes', false),
         greatest(o.sem_estoque_desde, o.anuncio_criado_em), o.criado_em
    from ocorrencias_pausa o
    cross join lateral (
      select
        case
          when o.quantidade > 0 then case
            when o.pausa_resultado = 'pausado' and o.status_anuncio = 'pausado' then 'pausado_com_estoque'
            when o.pausa_resultado in ('manual', 'pausado', 'fora_do_ar') then case when o.pausa_resultado = 'manual' then 'informado' else o.pausa_resultado end
            else 'estoque_reposto' end
          when o.status = 'ok' then case when o.pausa_resultado in ('pausado', 'fora_do_ar', 'estoque_reposto') then o.pausa_resultado else 'informado' end
          when o.reservada and o.criado_em > now() - interval '10 minutes' then 'andamento'
          when not coalesce(o.status in ('pendente', 'erro', 'alerta_manual'), false) and o.status_anuncio <> 'ativo' then null
          when o.canal <> 'mercado_livre' or not o.conectada then 'manual'
          when not p_automatica or not o.ligada or not o.elegivel then 'manual'
          when o.status = 'erro' or o.criado_em <= now() - interval '10 minutes' then 'conferir'
          else 'andamento'
        end as estado,
        case
          when o.canal <> 'mercado_livre' then 'sem_api'
          when not o.conectada then 'conta_desconectada'
          when not p_automatica or not o.ligada then 'automatica_desligada'
          when not o.elegivel then 'fora_do_corte'
          when o.erro is not null then o.erro
          else 'sem_confirmacao'
        end as motivo
    ) x
   where (p_user_id is null or o.user_id = p_user_id) and (p_peca_id is null or o.peca_id = p_peca_id)
     and x.estado is not null;
$$;
revoke execute on function situacoes_pausa(boolean, uuid, uuid) from public, anon;
grant execute on function situacoes_pausa(boolean, uuid, uuid) to authenticated, service_role;

-- A leitura do sino limita a lista, não a contagem das ações.
create function consultar_sino_pausas(p_automatica boolean) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  with situacoes as materialized (select * from situacoes_pausa(p_automatica, auth.uid())),
  resolucoes as (
    select e.anuncio_id, e.id as evento_id, p.titulo, p.id as peca_id, a.canal, a.url,
           e.concluido_em as data, ''::text as motivo, false as acao, false as informar, false as tentar,
           false as confirmar_loja, false as reconectar, false as ainda_ativo,
           case e.pausa_resultado when 'manual' then 'informado' else e.pausa_resultado end as estado
      from eventos_sync e
      join anuncios a on (a.user_id, a.id) = (e.user_id, e.anuncio_id)
      join produtos p on (p.user_id, p.id) = (a.user_id, a.produto_id)
     where e.user_id = auth.uid() and e.pausa_produto_id = p.id and e.status = 'ok'
       and e.pausa_resultado in ('manual', 'pausado', 'fora_do_ar')
       and e.concluido_em > now() - interval '7 days'
     order by e.concluido_em desc, e.id desc limit 5
  )
  select jsonb_build_object(
    'total', (select count(*) from situacoes where acao),
    'lista', coalesce((select jsonb_agg(s) from (
      select * from situacoes where estado in ('manual', 'conferir', 'andamento')
      order by acao desc, data desc, anuncio_id limit 20
    ) s), '[]'),
    'recentes', coalesce((select jsonb_agg(r) from resolucoes r), '[]')
  );
$$;
revoke execute on function consultar_sino_pausas(boolean) from public, anon;
grant execute on function consultar_sino_pausas(boolean) to authenticated;

-- Resolve apenas a ocorrência que o vendedor viu. O id opcional preserva o
-- caminho legado de anúncio local sem evento.
drop function confirmar_pausa_manual(uuid);
create function confirmar_pausa_manual(p_anuncio_id uuid, p_evento_id uuid default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_peca produtos;
  v_anuncio anuncios;
  v_evento ocorrencias_pausa;
  v_id uuid;
begin
  if v_user is null then raise exception 'nao_autenticado'; end if;
  select p.* into v_peca from produtos p join anuncios a on (a.user_id, a.produto_id) = (p.user_id, p.id)
   where a.user_id = v_user and a.id = p_anuncio_id and p.quantidade = 0 for update of p;
  if not found then raise exception 'anuncio_indisponivel'; end if;
  select * into v_anuncio from anuncios where user_id = v_user and id = p_anuncio_id and produto_id = v_peca.id for update;
  if not found then raise exception 'anuncio_indisponivel'; end if;
  select * into v_evento from ocorrencias_pausa where user_id = v_user and anuncio_id = p_anuncio_id;
  if p_evento_id is not null and v_evento.evento_id is distinct from p_evento_id then raise exception 'ocorrencia_desatualizada'; end if;
  if v_evento.reservada then raise exception 'pausa_em_andamento'; end if;
  if v_evento.status = 'ok' or (v_evento.evento_id is null and v_anuncio.status <> 'ativo') then return; end if;

  v_id := coalesce(v_evento.evento_id, abrir_ocorrencia_pausa(v_anuncio, v_peca));
  update eventos_sync set status = 'ok', concluido_em = clock_timestamp(), pausa_resultado = 'manual',
         travado_ate = null, pausa_reserva = null where user_id = v_user and id = v_id;
  update anuncios set status = 'pausado', atualizado_em = clock_timestamp()
   where user_id = v_user and id = p_anuncio_id and status = 'ativo';
end;
$$;
revoke execute on function confirmar_pausa_manual(uuid, uuid) from public, anon;
grant execute on function confirmar_pausa_manual(uuid, uuid) to authenticated;

-- A importação e a conferência de vendas compartilham a interpretação da
-- leitura do canal. Quem chama segura a peça e o anúncio nessa ordem.
create function aplicar_evidencia_pausa(
  p_anuncio anuncios, p_peca produtos, p_status status_anuncio, p_leitura timestamptz
) returns void language plpgsql set search_path = public, pg_temp as $$
declare
  v_ocorrencia ocorrencias_pausa;
begin
  if p_peca.quantidade is distinct from 0 or p_peca.id is distinct from p_anuncio.produto_id then return; end if;
  select * into v_ocorrencia from ocorrencias_pausa where user_id = p_anuncio.user_id and anuncio_id = p_anuncio.id;
  if p_status = 'ativo' and v_ocorrencia.status = 'ok' and p_leitura > v_ocorrencia.concluido_em then
    perform abrir_ocorrencia_pausa(p_anuncio, p_peca);
  elsif p_status in ('pausado', 'encerrado') and v_ocorrencia.status in ('pendente', 'erro', 'alerta_manual')
    and not v_ocorrencia.reservada and p_leitura >= v_ocorrencia.criado_em then
    update eventos_sync set status = 'ok', pausa_resultado = 'fora_do_ar', concluido_em = p_leitura,
           pausa_reserva = null, travado_ate = null
     where user_id = p_anuncio.user_id and id = v_ocorrencia.evento_id;
  end if;
end;
$$;
revoke execute on function aplicar_evidencia_pausa(anuncios, produtos, status_anuncio, timestamptz) from public, anon, authenticated;

-- A conferência da venda também traz evidência para o sino. O vínculo com
-- a loja é revalidado porque o OAuth pode ter mudado durante a leitura.
create function registrar_leituras_de_pausa(
  p_user_id uuid, p_conta_id uuid, p_anuncios uuid[], p_status status_anuncio, p_observado_em timestamptz
) returns void language plpgsql set search_path = public, pg_temp as $$
declare
  v_peca produtos;
  v_anuncio anuncios;
  v_loja text;
begin
  select id_externo into v_loja from contas_canal where user_id = p_user_id and id = p_conta_id and canal = 'mercado_livre';
  if v_loja is null then return; end if;
  for v_peca in select p.* from produtos p
    where p.user_id = p_user_id and p.quantidade = 0 and exists (
      select from anuncios a where (a.user_id, a.produto_id) = (p.user_id, p.id) and a.id = any(p_anuncios)
    ) order by p.id for update of p
  loop
    for v_anuncio in update anuncios
      set status = p_status, status_canal_em = p_observado_em, atualizado_em = clock_timestamp()
      where user_id = p_user_id and conta_id = p_conta_id and loja_id = v_loja and produto_id = v_peca.id
        and canal = 'mercado_livre' and id = any(p_anuncios)
        and p_observado_em >= greatest(status_canal_em, atualizado_em)
      returning *
    loop
      perform aplicar_evidencia_pausa(v_anuncio, v_peca, p_status, p_observado_em);
    end loop;
  end loop;
end;
$$;
revoke execute on function registrar_leituras_de_pausa(uuid, uuid, uuid[], status_anuncio, timestamptz)
from public, anon, authenticated;
grant execute on function registrar_leituras_de_pausa(uuid, uuid, uuid[], status_anuncio, timestamptz),
  aplicar_evidencia_pausa(anuncios, produtos, status_anuncio, timestamptz),
  abrir_ocorrencia_pausa(anuncios, produtos, uuid) to service_role;

-- Reimportar captura uma nova leitura do canal. Uma leitura mais recente de
-- anúncio ativo abre um evento novo, preservando a confirmação anterior.
alter function importar_anuncio_mercado_livre(uuid, text, text, text, integer, integer, status_anuncio, text)
rename to importar_anuncio_mercado_livre_base;
revoke execute on function importar_anuncio_mercado_livre_base(uuid, text, text, text, integer, integer, status_anuncio, text)
from public, anon, authenticated;
create function importar_anuncio_mercado_livre(
  p_conta_id uuid, p_id_externo text, p_url text, p_titulo text, p_preco_centavos integer,
  p_quantidade integer, p_status status_anuncio, p_foto_url text default null, p_observado_em timestamptz default null,
  p_status_confirmado boolean default true
) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_peca produtos;
  v_anuncio anuncios;
  v_resultado text;
  v_leitura timestamptz := least(coalesce(p_observado_em, clock_timestamp()), clock_timestamp());
begin
  select p.* into v_peca from produtos p join anuncios a on (a.user_id, a.produto_id) = (p.user_id, p.id)
   where a.user_id = v_user and a.canal = 'mercado_livre' and a.id_externo = p_id_externo for update of p;

  if v_peca.id is not null and exists (
    select from anuncios a where a.user_id = v_user and a.canal = 'mercado_livre' and a.id_externo = p_id_externo
      and greatest(a.status_canal_em, a.atualizado_em) > v_leitura
  ) then return 'ignorado'; end if;
  v_resultado := importar_anuncio_mercado_livre_base(
    p_conta_id, p_id_externo, p_url, p_titulo, p_preco_centavos, p_quantidade, p_status, p_foto_url
  );
  update anuncios set status_canal_em = case when p_status_confirmado then v_leitura else null end
   where user_id = v_user and canal = 'mercado_livre' and id_externo = p_id_externo
   returning * into v_anuncio;

  if p_status_confirmado then
    perform aplicar_evidencia_pausa(v_anuncio, v_peca, p_status, v_leitura);
  end if;
  return v_resultado;
end;
$$;
revoke execute on function importar_anuncio_mercado_livre(uuid, text, text, text, integer, integer, status_anuncio, text, timestamptz, boolean)
from public, anon;
grant execute on function importar_anuncio_mercado_livre(uuid, text, text, text, integer, integer, status_anuncio, text, timestamptz, boolean)
to authenticated;

create function tentar_pausa_novamente(p_evento_id uuid, p_confirmar_loja boolean default false) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_user uuid := auth.uid();
  v_peca produtos;
  v_anuncio anuncios;
  v_evento eventos_sync;
  v_atual ocorrencias_pausa;
begin
  if v_user is null then raise exception 'nao_autenticado'; end if;
  select * into v_evento from eventos_sync where user_id = v_user and id = p_evento_id;
  select * into v_peca from produtos where user_id = v_user and id = v_evento.pausa_produto_id and quantidade = 0 for update;
  select * into v_anuncio from anuncios where user_id = v_user and id = v_evento.anuncio_id and produto_id = v_peca.id for update;
  select * into v_atual from ocorrencias_pausa where user_id = v_user and anuncio_id = v_anuncio.id;
  if p_evento_id is null or v_atual.evento_id is distinct from p_evento_id or not v_atual.ligada or not v_atual.conectada
    or v_anuncio.canal <> 'mercado_livre' then raise exception 'pausa_indisponivel'; end if;
  if v_atual.status = 'pendente' and v_atual.elegivel and
     (v_atual.criado_em > now() - interval '10 minutes' or v_atual.pausa_solicitada_em is not null)
  then return; end if;
  if v_atual.reservada or v_atual.status = 'ok'
    or v_atual.erro = 'outro_titular' or (v_atual.erro = 'reconectar' and not v_atual.reconectada)
    or (not v_atual.elegivel and not p_confirmar_loja)
    or (v_atual.elegivel and v_atual.status = 'erro' and v_atual.erro not in ('temporario', 'limite', 'sem_confirmacao', 'reconectar'))
  then raise exception 'pausa_indisponivel'; end if;

  update eventos_sync set status = 'pendente', concluido_em = null,
         pausa_solicitada_em = clock_timestamp(), pausa_reserva = null, travado_ate = null,
         proxima_tentativa_em = greatest(proxima_tentativa_em, now())
   where user_id = v_user and id = p_evento_id;
  insert into eventos_sync (user_id, anuncio_id, acao, status, concluido_em, pausa_produto_id, pausa_ciclo, pausa_origem_id)
  values (v_user, v_anuncio.id, 'solicitar_pausa', 'ok', now(), v_peca.id, v_peca.sem_estoque_desde, p_evento_id);
end;
$$;
revoke execute on function tentar_pausa_novamente(uuid, boolean) from public, anon;
grant execute on function tentar_pausa_novamente(uuid, boolean) to authenticated;

create function reservar_pausa(p_user_id uuid, p_conta_id uuid)
returns table (evento_id uuid, reserva uuid, item text, loja text, tentativas integer)
language sql set search_path = public, pg_temp as $$
  with candidata as (
    select e.id, c.atualizada_em from eventos_sync e
    join ocorrencias_pausa o on (o.user_id, o.evento_id) = (e.user_id, e.id)
    join anuncios a on (a.user_id, a.id) = (o.user_id, o.anuncio_id)
    join produtos p on (p.user_id, p.id) = (o.user_id, o.peca_id)
    join contas_canal c on (c.user_id, c.id) = (a.user_id, a.conta_id)
    where e.user_id = p_user_id and a.conta_id = p_conta_id and a.canal = 'mercado_livre'
      and a.id_externo ~ '^MLB[0-9]+$' and o.quantidade = 0 and o.elegivel and o.ligada and o.conectada
      and e.acao = 'pausar' and e.status = 'pendente' and e.proxima_tentativa_em <= now()
      and (e.travado_ate is null or e.travado_ate <= now())
    order by e.proxima_tentativa_em, e.id for update of p skip locked limit 1
  )
  update eventos_sync e set pausa_reserva = gen_random_uuid(), travado_ate = now() + interval '45 seconds',
         tentativas = e.tentativas + 1, pausa_conta_em = candidata.atualizada_em
    from candidata
   where e.user_id = p_user_id and e.id = candidata.id and e.status = 'pendente'
     and (e.travado_ate is null or e.travado_ate <= now()) and e.proxima_tentativa_em <= now()
   returning e.id, e.pausa_reserva, e.pausa_item, e.pausa_loja_id, e.tentativas;
$$;

-- Conferida novamente imediatamente antes do PUT. Só esta reserva tem direito
-- à escrita remota e só enquanto a peça e a loja continuam elegíveis.
create function pausa_ainda_elegivel(p_user_id uuid, p_evento_id uuid, p_reserva uuid)
returns boolean language sql set search_path = public, pg_temp as $$
  select exists (
    select from ocorrencias_pausa o join eventos_sync e on (e.user_id, e.id) = (o.user_id, o.evento_id)
     where o.user_id = p_user_id and o.evento_id = p_evento_id and e.pausa_reserva = p_reserva
       and o.reservada and o.elegivel and o.ligada and o.conectada and o.quantidade = 0 and e.status = 'pendente'
  );
$$;

create function concluir_tentativa_pausa(
  p_user_id uuid, p_evento_id uuid, p_reserva uuid, p_resultado text, p_erro text,
  p_status_canal status_anuncio, p_observado_em timestamptz, p_proxima timestamptz
) returns void language plpgsql set search_path = public, pg_temp as $$
declare
  v_evento eventos_sync;
  v_peca produtos;
  v_anuncio anuncios;
begin
  select * into v_evento from eventos_sync where user_id = p_user_id and id = p_evento_id;
  select * into v_peca from produtos where user_id = p_user_id and id = v_evento.pausa_produto_id for update;
  select * into v_anuncio from anuncios where user_id = p_user_id and id = v_evento.anuncio_id for update;

  update eventos_sync set
    status = case when p_resultado is not null then 'ok'::status_sync
                  when p_proxima is not null then 'pendente'::status_sync else 'erro'::status_sync end,
    erro = p_erro, pausa_resultado = p_resultado,
    concluido_em = case when p_resultado is not null or p_proxima is null then clock_timestamp() end,
    proxima_tentativa_em = coalesce(p_proxima, proxima_tentativa_em), pausa_reserva = null, travado_ate = null
  where user_id = p_user_id and id = p_evento_id and status = 'pendente'
    and pausa_reserva = p_reserva and travado_ate > now();

  if not found or p_status_canal is null or v_anuncio.produto_id is distinct from v_peca.id
     or v_anuncio.id_externo is distinct from v_evento.pausa_item or v_anuncio.loja_id is distinct from v_evento.pausa_loja_id
  then return; end if;
  if v_anuncio.status_canal_em is null or p_observado_em >= v_anuncio.status_canal_em then
    update anuncios set status = p_status_canal, status_canal_em = p_observado_em, atualizado_em = clock_timestamp()
     where user_id = p_user_id and id = v_anuncio.id;
  elsif p_resultado is not null and v_anuncio.status = 'ativo' and v_peca.sem_estoque_desde = v_evento.pausa_ciclo
      and exists (select from ocorrencias_pausa where user_id = p_user_id and anuncio_id = v_anuncio.id and evento_id = p_evento_id) then
    perform abrir_ocorrencia_pausa(v_anuncio, v_peca);
  end if;
end;
$$;

revoke execute on function reservar_pausa(uuid, uuid), pausa_ainda_elegivel(uuid, uuid, uuid),
  concluir_tentativa_pausa(uuid, uuid, uuid, text, text, status_anuncio, timestamptz, timestamptz)
from public, anon, authenticated;
grant execute on function reservar_pausa(uuid, uuid), pausa_ainda_elegivel(uuid, uuid, uuid),
  concluir_tentativa_pausa(uuid, uuid, uuid, text, text, status_anuncio, timestamptz, timestamptz)
to service_role;
