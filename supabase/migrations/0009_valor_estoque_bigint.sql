-- Calcula o valor do estoque em bigint.
-- A 0005 multiplicava dois integer. Um único anúncio acima de R$ 21.474.836,47
-- (preço × quantidade) passava do limite, a consulta inteira falhava e o vendedor
-- perdia o valor do estoque todo. Um anúncio de R$ 3.000 com 9.999 unidades basta.
--
-- Só a conta muda. Colunas e prioridade de preço são as da 0005.
--
-- A view é trocada no lugar, sem apagar, para manter as permissões que ela já tem.
-- Isso exige os mesmos tipos nas colunas: a soma de bigint sai como numeric, por isso
-- o total volta para bigint.
-- security_invoker precisa vir de novo. Sem ele, a troca desliga a opção, a RLS deixa
-- de valer e um vendedor vê o estoque dos outros.
create or replace view valor_estoque
with (security_invoker = true) as
select
  p.user_id,
  coalesce(sum(p.quantidade), 0) as pecas,
  coalesce(sum(p.quantidade::bigint * preco.preco_centavos), 0)::bigint as valor_centavos,
  count(*) filter (where preco.preco_centavos is null) as pecas_sem_preco
from produtos p
left join lateral (
  select a.preco_centavos
    from anuncios a
   where a.produto_id = p.id
     and a.user_id = p.user_id
     and a.preco_centavos is not null
   order by
     case when a.canal = 'mercado_livre' then 0 else 1 end,
     case when a.status = 'ativo' then 0 else 1 end,
     a.atualizado_em desc
   limit 1
) preco on true
group by p.user_id;
