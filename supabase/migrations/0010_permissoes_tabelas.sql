-- Libera para o vendedor logado as tabelas e a view que o Pilar usa.
--
-- Desde 30/10/2026 o Supabase não libera mais sozinho o que nasce no esquema public.
-- Sem estas linhas, um projeto novo recusa toda leitura do app com "permission denied".
--
-- Precisa rodar depois da 0005. Ela apaga e recria valor_estoque, e a view recriada
-- nasce sem permissão. Rodar esta migration de novo não muda nada.
--
-- O grant diz o que o vendedor pode fazer em cada tabela, e a RLS continua limitando às
-- linhas dele. Visitante (anon) e chave de serviço (service_role) ficam de fora porque o
-- app não lê nem grava com eles.

grant select, insert, update, delete on contas_canal, produtos, anuncios to authenticated;

-- Vendas e eventos são histórico: o vendedor cria e lê. As poucas colunas que ele pode
-- mudar foram liberadas na 0006.
grant select, insert on pedidos, eventos_sync to authenticated;

grant select on valor_estoque to authenticated;
