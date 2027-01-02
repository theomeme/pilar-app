-- O corte muda quando o vendedor religa o e-mail. Uma fila antiga não volta a valer.
create table preferencias_notificacao (
  user_id uuid primary key references auth.users (id) on delete cascade,
  alertas_pausa_email boolean not null default false,
  alertas_pausa_desde timestamptz
);
alter table preferencias_notificacao enable row level security;
create policy dono on preferencias_notificacao for select using (auth.uid() = user_id);
revoke all on preferencias_notificacao from anon, authenticated, service_role;
grant select on preferencias_notificacao to authenticated;

create function configurar_alertas_pausa(p_ligar boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'nao_autenticado'; end if;
  insert into preferencias_notificacao as n (user_id, alertas_pausa_email, alertas_pausa_desde)
  values (auth.uid(), p_ligar, case when p_ligar then clock_timestamp() end)
  on conflict (user_id) do update set alertas_pausa_email = excluded.alertas_pausa_email,
    alertas_pausa_desde = case when not n.alertas_pausa_email and excluded.alertas_pausa_email
                             then excluded.alertas_pausa_desde else n.alertas_pausa_desde end;
end;
$$;
revoke execute on function configurar_alertas_pausa(boolean) from public, anon;
grant execute on function configurar_alertas_pausa(boolean) to authenticated;

create table entregas_alerta_pausa (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  pausa_id uuid not null,
  envio_id uuid not null,
  meio text not null default 'email' check (meio = 'email'),
  status text not null default 'pendente' check (status in ('pendente', 'aceito', 'cancelado', 'erro')),
  tentativas integer not null default 0,
  disponivel_em timestamptz not null default now(),
  reservada_ate timestamptz,
  reserva uuid,
  primeira_chamada_em timestamptz,
  criada_em timestamptz not null default now(),
  resend_id text,
  falha text,
  destinatario text,
  mensagem jsonb,
  unique (user_id, pausa_id, meio),
  foreign key (user_id, pausa_id) references eventos_sync(user_id, id) on delete cascade,
  foreign key (user_id, envio_id) references eventos_sync(user_id, id) on delete cascade
);
alter table entregas_alerta_pausa enable row level security;
revoke all on entregas_alerta_pausa from anon, authenticated, service_role;
grant select (id, user_id, status, tentativas, criada_em, disponivel_em, falha, resend_id) on entregas_alerta_pausa to service_role;
create index entregas_alerta_pausa_fila on entregas_alerta_pausa (disponivel_em, criada_em) where status = 'pendente';

create function motivo_alerta_pausa(p_estado text, p_motivo text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select case
    when p_estado = 'manual' then case p_motivo
      when 'conta_desconectada' then 'A conta do canal está desconectada. Pause o anúncio no canal.'
      when 'sem_api' then 'Esta pausa precisa ser feita no canal.'
      else 'A pausa automática não está disponível para este anúncio. Pause no canal.' end
    when p_motivo = 'reconectar' then 'O canal não autorizou a pausa. Reconecte sua conta.'
    when p_motivo = 'outro_titular' then 'O anúncio não corresponde à loja vinculada. Confira no canal.'
    else 'A pausa ainda não foi confirmada.' end;
$$;

-- Materializa a rede de segurança só para riscos dentro do corte. A criação da
-- ocorrência disputa o mesmo lock da confirmação manual e da pausa automática.
create function enfileirar_alertas_pausa(p_automatica boolean, p_limite integer) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v record;
  v_peca produtos;
  v_anuncio anuncios;
  v_pausa uuid;
  v_envio uuid;
  v_nova uuid;
  v_email text;
begin
  for v in
    select s.* from preferencias_notificacao n
    cross join lateral situacoes_pausa(p_automatica, n.user_id) s
    where n.alertas_pausa_email and s.acao
      and coalesce(s.criado_em, s.risco_desde) >= n.alertas_pausa_desde
      and not exists (select from entregas_alerta_pausa d
        where d.user_id = n.user_id and d.pausa_id = s.evento_id)
    order by coalesce(s.criado_em, s.risco_desde), s.anuncio_id
    limit least(greatest(p_limite, 0), 100)
  loop
    select * into v_peca from produtos where user_id = v.user_id and id = v.peca_id and quantidade = 0 for update skip locked;
    if not found then continue; end if;
    select * into v_anuncio from anuncios where user_id = v.user_id and id = v.anuncio_id and produto_id = v_peca.id for update;
    if not found then continue; end if;
    select s.evento_id into v_pausa
      from situacoes_pausa(p_automatica, v.user_id, v_peca.id) s
      join preferencias_notificacao n on n.user_id = s.user_id
     where s.anuncio_id = v_anuncio.id and s.acao and n.alertas_pausa_email
       and coalesce(s.criado_em, s.risco_desde) >= n.alertas_pausa_desde;
    if not found then continue; end if;
    if v_pausa is null then
      v_pausa := abrir_ocorrencia_pausa(v_anuncio, v_peca);
      update eventos_sync set status = 'alerta_manual' where user_id = v.user_id and id = v_pausa;
    end if;
    if exists (select from entregas_alerta_pausa where user_id = v.user_id and pausa_id = v_pausa) then continue; end if;
    insert into eventos_sync (user_id, anuncio_id, acao, status)
    values (v.user_id, v_anuncio.id, 'enviar_alerta_pausa', 'pendente') returning id into v_envio;
    select email into v_email from auth.users where id = v.user_id and email_confirmed_at is not null;
    insert into entregas_alerta_pausa (user_id, pausa_id, envio_id, destinatario) values (v.user_id, v_pausa, v_envio, v_email)
      on conflict (user_id, pausa_id, meio) do nothing returning id into v_nova;
    if v_nova is null then
      delete from eventos_sync where user_id = v.user_id and id = v_envio;
    end if;
  end loop;
end;
$$;

create function reservar_alerta_pausa(p_automatica boolean, p_enviar boolean default true)
returns table (id uuid, reserva uuid)
language sql security definer set search_path = public, pg_temp as $$
  with candidata as (
    select d.id from entregas_alerta_pausa d
     where d.status = 'pendente' and (d.reservada_ate is null or d.reservada_ate <= now())
       and ((p_enviar and d.disponivel_em <= now()) or d.primeira_chamada_em <= now() - interval '12 hours' or not exists (
         select from eventos_sync e
         cross join lateral situacoes_pausa(p_automatica, d.user_id, e.pausa_produto_id) s
         join preferencias_notificacao n on n.user_id = s.user_id
         join auth.users u on u.id = n.user_id
         where (e.user_id, e.id) = (d.user_id, d.pausa_id) and s.evento_id = e.id
           and s.estado in ('manual', 'conferir', 'andamento')
           and n.alertas_pausa_email and e.criado_em >= n.alertas_pausa_desde
           and d.destinatario = u.email and u.email_confirmed_at is not null
       ))
     order by d.disponivel_em, d.criada_em, d.id for update of d skip locked limit 1
  )
  update entregas_alerta_pausa d set reserva = gen_random_uuid(), reservada_ate = now() + interval '30 seconds'
   where d.id = (select candidata.id from candidata)
   returning d.id, d.reserva;
$$;

create function finalizar_alerta_pausa(
  p_id uuid, p_reserva uuid, p_status text, p_falha text, p_resend_id text, p_proxima timestamptz
) returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_entrega entregas_alerta_pausa;
begin
  update entregas_alerta_pausa
     set status = case when p_status = 'pendente' and p_proxima >= primeira_chamada_em + interval '12 hours'
                       then 'erro' else p_status end,
         falha = case when p_status = 'pendente' and p_proxima >= primeira_chamada_em + interval '12 hours'
                      then 'prazo_expirado' else p_falha end,
         disponivel_em = coalesce(p_proxima, disponivel_em), resend_id = p_resend_id,
         mensagem = case when p_status = 'pendente' and p_proxima < primeira_chamada_em + interval '12 hours'
                         then mensagem end,
         destinatario = case when p_status = 'pendente' and p_proxima < primeira_chamada_em + interval '12 hours'
                             then destinatario end,
         reserva = null, reservada_ate = null
   where id = p_id and reserva = p_reserva and reservada_ate > now() and status = 'pendente'
   returning * into v_entrega;
  if not found then return null; end if;
  update eventos_sync
     set status = case v_entrega.status when 'aceito' then 'ok'::status_sync when 'erro' then 'erro'::status_sync
                                       when 'cancelado' then 'ok'::status_sync else 'pendente'::status_sync end,
         tentativas = v_entrega.tentativas, erro = v_entrega.falha,
         concluido_em = case when v_entrega.status <> 'pendente' then clock_timestamp() end
   where user_id = v_entrega.user_id and id = v_entrega.envio_id;
  return v_entrega.status;
end;
$$;

create function escapar_html_pausa(p_texto text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select replace(replace(replace(replace(p_texto, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;');
$$;

-- Valida no último passo antes da chamada e grava todos os campos que o Resend
-- recebe. Uma retentativa usa o mesmo corpo mesmo se título/remetente mudarem.
create function preparar_alerta_pausa(
  p_id uuid, p_reserva uuid, p_automatica boolean, p_origem text, p_remetente text, p_enviar boolean default true
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_entrega entregas_alerta_pausa;
  v_situacao record;
  v_email text;
  v_link text;
  v_texto text;
  v_canal text;
begin
  select * into v_entrega from entregas_alerta_pausa
   where id = p_id and reserva = p_reserva and reservada_ate > now() and status = 'pendente' for update;
  if not found then return null; end if;

  select s.* into v_situacao from eventos_sync e
  cross join lateral situacoes_pausa(p_automatica, v_entrega.user_id, e.pausa_produto_id) s
  join preferencias_notificacao n on n.user_id = s.user_id
  where (e.user_id, e.id) = (v_entrega.user_id, v_entrega.pausa_id)
    and s.evento_id = e.id and s.estado in ('manual', 'conferir', 'andamento')
    and n.alertas_pausa_email and e.criado_em >= n.alertas_pausa_desde;
  if not found then
    perform finalizar_alerta_pausa(p_id, p_reserva, 'cancelado', 'pendencia_encerrada', null, null);
    return jsonb_build_object('estado', 'cancelado');
  end if;

  select email into v_email from auth.users
   where id = v_entrega.user_id and email_confirmed_at is not null and nullif(email, '') is not null;
  if v_email is null or v_entrega.destinatario is distinct from v_email then
    perform finalizar_alerta_pausa(p_id, p_reserva, 'cancelado', 'endereco_alterado', null, null);
    return jsonb_build_object('estado', 'cancelado');
  end if;
  if v_entrega.primeira_chamada_em <= now() - interval '12 hours' then
    perform finalizar_alerta_pausa(p_id, p_reserva, 'erro', 'prazo_expirado', null, null);
    return jsonb_build_object('estado', 'erro');
  end if;

  -- Uma retentativa pedida depois de enfileirar o e-mail pode reabrir a janela
  -- de processamento. A mesma entrega espera até dez minutos da ocorrência.
  if not p_enviar or v_situacao.estado = 'andamento' then
    update entregas_alerta_pausa set reserva = null, reservada_ate = null,
           disponivel_em = case when p_enviar then greatest(disponivel_em, v_situacao.criado_em + interval '10 minutes')
                                else disponivel_em end
     where id = p_id and user_id = v_entrega.user_id;
    return null;
  end if;

  if v_entrega.mensagem is null then
    v_canal := case v_situacao.canal when 'mercado_livre' then 'Mercado Livre' when 'enjoei' then 'Enjoei' else 'Amazon' end;
    v_link := p_origem || '/pecas/' || v_situacao.peca_id || '?pausa=' || v_situacao.evento_id;
    v_texto := motivo_alerta_pausa(v_situacao.estado, v_situacao.motivo);
    v_entrega.mensagem := jsonb_build_object(
      'from', p_remetente, 'to', jsonb_build_array(v_email), 'subject', 'Confira um anúncio de peça sem estoque',
      'text', v_situacao.titulo || ' · ' || v_canal || E'\n\n' || v_texto || E'\n\nVer pendência no Pilar: ' || v_link,
      'html', '<p><strong>' || escapar_html_pausa(v_situacao.titulo) || '</strong> · ' || v_canal || '</p><p>' ||
              v_texto || '</p><p><a href="' || escapar_html_pausa(v_link) || '">Ver pendência no Pilar</a></p>'
    );
  end if;
  update entregas_alerta_pausa set mensagem = v_entrega.mensagem, tentativas = tentativas + 1,
         primeira_chamada_em = coalesce(primeira_chamada_em, clock_timestamp())
   where id = p_id and user_id = v_entrega.user_id returning tentativas into v_entrega.tentativas;
  return jsonb_build_object('estado', 'enviar', 'mensagem', v_entrega.mensagem, 'tentativas', v_entrega.tentativas);
end;
$$;

-- Indicadores do piloto, sem destinatário nem conteúdo.
create function resumo_alertas_pausa() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'pendentes', (select count(*) from entregas_alerta_pausa where status = 'pendente'),
    'idade_maxima_segundos', (select extract(epoch from now() - min(criada_em))::int
      from entregas_alerta_pausa where status = 'pendente'),
    'aceitos', (select count(*) from entregas_alerta_pausa where status = 'aceito'),
    'cancelados', (select count(*) from entregas_alerta_pausa where status = 'cancelado'),
    'falhas_por_codigo', coalesce((select jsonb_object_agg(codigo, total) from (
      select coalesce(falha, 'desconhecida') codigo, count(*) total from entregas_alerta_pausa
       where status = 'erro' group by 1) falhas), '{}'::jsonb)
  );
$$;

revoke execute on function enfileirar_alertas_pausa(boolean, integer), reservar_alerta_pausa(boolean, boolean),
  preparar_alerta_pausa(uuid, uuid, boolean, text, text, boolean), finalizar_alerta_pausa(uuid, uuid, text, text, text, timestamptz),
  resumo_alertas_pausa() from public, anon, authenticated;
grant execute on function enfileirar_alertas_pausa(boolean, integer), reservar_alerta_pausa(boolean, boolean),
  preparar_alerta_pausa(uuid, uuid, boolean, text, text, boolean), finalizar_alerta_pausa(uuid, uuid, text, text, text, timestamptz),
  resumo_alertas_pausa() to service_role;
