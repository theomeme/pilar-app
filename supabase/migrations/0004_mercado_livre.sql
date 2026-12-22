-- Conexão com o Mercado Livre.
-- Guarda os escopos concedidos e quando a conta foi atualizada (troca ou renovação).
-- A unicidade do anúncio passa a ser por vendedor: dois vendedores podem ter o
-- mesmo MLB. Anúncio do Enjoei sem id_externo continua permitido, porque NULL
-- não conflita na restrição de unicidade.
-- Ao desconectar, os anúncios importados permanecem: conta_id fica nulo em vez
-- de apagar o anúncio (o ON DELETE CASCADE atual apagaria a linha).

alter table contas_canal
  add column escopos text,
  add column atualizada_em timestamptz not null default now();

alter table anuncios drop constraint anuncios_canal_id_externo_key;

alter table anuncios
  add constraint anuncios_user_id_canal_id_externo_key
  unique (user_id, canal, id_externo);

alter table anuncios drop constraint anuncios_conta_id_fkey;

alter table anuncios
  add constraint anuncios_conta_id_fkey
  foreign key (conta_id) references contas_canal (id) on delete set null;
