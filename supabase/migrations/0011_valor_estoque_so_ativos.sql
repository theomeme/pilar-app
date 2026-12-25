-- Tira as peças pausadas do valor do estoque.
-- A 0009 somava toda peça com quantidade, mesmo sem nenhum anúncio à venda, e o painel
-- mostrava mais do que o vendedor tem no ar. Peça pausada continua importada e na lista,
-- só sai da soma. pecas_pausadas diz quantas ficaram de fora.
--
-- Pausada é a peça com estoque que tem anúncio, mas nenhum ativo (pausado ou encerrado).
-- Peça sem anúncio nenhum não está pausada: conta em pecas e em pecas_sem_preco, como antes.
--
-- O preço passa a vir primeiro do anúncio ativo, e só depois do Mercado Livre: pausada lá e
-- ativa no Enjoei, a peça vale o preço do Enjoei. Se o ativo não tem preço, vale o do outro.
--
-- A view é trocada no lugar, para manter as permissões. Por isso as colunas antigas ficam na
-- mesma ordem e com os mesmos tipos, e as novas vão no fim. security_invoker precisa vir de
-- novo: sem ele, a RLS deixa de valer e um vendedor vê o estoque dos outros.
create or replace view valor_estoque
with (security_invoker = true) as
select
  p.user_id,
  coalesce(sum(p.quantidade) filter (where not situacao.pausada), 0) as pecas,
  coalesce(
    sum(p.quantidade::bigint * preco.preco_centavos) filter (where not situacao.pausada), 0
  )::bigint as valor_centavos,
  count(*) filter (where preco.preco_centavos is null and not situacao.pausada) as pecas_sem_preco,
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
