-- Conta em "Sem preço" só as peças em estoque, como "Com preço" já faz.
-- A 0011 incluía as peças zeradas em pecas_sem_preco. O painel mostrava como pendência
-- peças já vendidas, que não entram no total nem em nenhuma das outras contagens.
--
-- Só essa contagem muda. A view é trocada no lugar, com as colunas da 0011 na mesma ordem e
-- com os mesmos tipos. security_invoker precisa vir de novo: sem ele, a RLS deixa de valer e
-- um vendedor vê o estoque dos outros.
create or replace view valor_estoque
with (security_invoker = true) as
select
  p.user_id,
  coalesce(sum(p.quantidade) filter (where not situacao.pausada), 0) as pecas,
  coalesce(
    sum(p.quantidade::bigint * preco.preco_centavos) filter (where not situacao.pausada), 0
  )::bigint as valor_centavos,
  count(*) filter (
    where preco.preco_centavos is null and p.quantidade > 0 and not situacao.pausada
  ) as pecas_sem_preco,
  count(*) filter (
    where preco.preco_centavos is not null and p.quantidade > 0 and not situacao.pausada
  ) as pecas_com_preco,
  count(*) filter (where situacao.pausada) as pecas_pausadas
from produtos p
-- Sem anúncio, bool_or devolve null e a peça não conta como pausada.
cross join lateral (
  select coalesce(p.quantidade > 0 and not bool_or(a.status = 'ativo'), false) as pausada
    from anuncios a
   where a.produto_id = p.id
     and a.user_id = p.user_id
) situacao
left join lateral (
  select a.preco_centavos
    from anuncios a
   where a.produto_id = p.id
     and a.user_id = p.user_id
     and a.preco_centavos is not null
   order by
     case when a.status = 'ativo' then 0 else 1 end,
     case when a.canal = 'mercado_livre' then 0 else 1 end,
     a.atualizado_em desc
   limit 1
) preco on true
group by p.user_id;

-- A 0005 recria a view, e o Supabase não libera mais sozinho o que é recriado.
grant select on valor_estoque to authenticated;
