-- Impede uma segunda conta do Mercado Livre no mesmo vendedor e um segundo anúncio do
-- Enjoei na mesma peça.
-- O app já trabalha com uma conta e um link. Com duas contas, conectar, importar e o painel
-- param de funcionar. Com dois links na peça, a ficha mostra só um. Até aqui só o app evitava
-- a segunda linha, e dois pedidos ao mesmo tempo podiam passar.
--
-- Se o banco já tiver uma duplicata, a migration para com erro e não muda nada.
--
-- O mesmo link pode estar em duas peças até o vendedor juntar as duas, por isso a regra é um
-- anúncio do Enjoei por peça. Quando a peça é excluída, o anúncio fica com produto_id nulo,
-- e linhas com nulo não contam como repetidas.
create unique index contas_canal_um_mercado_livre_idx
  on contas_canal (user_id) where canal = 'mercado_livre';

create unique index anuncios_um_enjoei_por_peca_idx
  on anuncios (user_id, produto_id) where canal = 'enjoei';
