-- Prende cada linha ao vendedor dela nas referências e no número da venda.
--
-- A RLS confere o dono da própria linha. A chave estrangeira conferia só se o id
-- existia. Com user_id nas duas pontas, uma linha só aponta para dados do mesmo
-- vendedor, inclusive quando quem escreve é o servidor, que não passa pela RLS.
--
-- Se o banco já tiver uma referência entre vendedores, a migration para com erro e
-- não muda nada.

alter table produtos add constraint produtos_user_id_id_key unique (user_id, id);
alter table contas_canal add constraint contas_canal_user_id_id_key unique (user_id, id);
alter table anuncios add constraint anuncios_user_id_id_key unique (user_id, id);

-- O número da venda é único por vendedor, não no banco inteiro. Duas contas do Pilar ligadas
-- à mesma loja do Mercado Livre precisam registrar a mesma venda, cada uma no seu estoque.
alter table pedidos
  add constraint pedidos_user_id_id_key unique (user_id, id),
  drop constraint pedidos_canal_id_externo_key,
  add constraint pedidos_user_id_canal_id_externo_key unique (user_id, canal, id_externo);

-- "set null (coluna)" limpa só a referência. Sem a lista, o Postgres limparia também o user_id.
alter table anuncios
  drop constraint anuncios_produto_id_fkey,
  add constraint anuncios_produto_id_fkey
    foreign key (user_id, produto_id) references produtos (user_id, id) on delete set null (produto_id),
  drop constraint anuncios_conta_id_fkey,
  add constraint anuncios_conta_id_fkey
    foreign key (user_id, conta_id) references contas_canal (user_id, id) on delete set null (conta_id);

alter table pedidos
  drop constraint pedidos_anuncio_id_fkey,
  add constraint pedidos_anuncio_id_fkey
    foreign key (user_id, anuncio_id) references anuncios (user_id, id) on delete set null (anuncio_id);

alter table eventos_sync
  drop constraint eventos_sync_anuncio_id_fkey,
  add constraint eventos_sync_anuncio_id_fkey
    foreign key (user_id, anuncio_id) references anuncios (user_id, id) on delete set null (anuncio_id),
  drop constraint eventos_sync_pedido_id_fkey,
  add constraint eventos_sync_pedido_id_fkey
    foreign key (user_id, pedido_id) references pedidos (user_id, id) on delete set null (pedido_id);

-- Vendas e eventos são histórico: o vendedor cria e lê, mas não apaga nem reescreve.
-- Ele muda só o que as funções do Pilar mudam em nome dele: o andamento de um evento
-- ("Já pausei") e o anúncio de uma venda ou evento (juntar duas peças).
revoke update, delete on pedidos, eventos_sync from anon, authenticated;
grant update (anuncio_id) on pedidos to authenticated;
grant update (anuncio_id, status, concluido_em) on eventos_sync to authenticated;
