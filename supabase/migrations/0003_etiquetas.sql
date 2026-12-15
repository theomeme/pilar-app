-- Etiquetas para organizar as peças por coleção.
create table etiquetas (
  id bigint generated always as identity primary key,
  nome text not null,
  preco_sugerido numeric(10, 2)
);
