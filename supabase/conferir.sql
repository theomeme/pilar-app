-- Mostra quais migrations já estão neste banco. Só lê, não muda nada.
-- Cole no SQL Editor do Supabase antes e depois de aplicar uma migration.
--
-- Confere o que cada migration deixou no banco, e não o histórico. Por isso vale também para
-- o que foi colado à mão, e acusa quando uma migration antiga foi repetida e desfez uma nova.
--
-- Toda migration nova ganha uma linha aqui. src/testes/conferir.test.ts falha sem ela.
with
  colunas as (
    select table_name || '.' || column_name as nome
      from information_schema.columns
     where table_schema = 'public'
  ),
  funcoes as (
    select proname as nome, proargnames as parametros, proconfig as opcoes, prosrc as codigo
      from pg_proc
     where pronamespace = 'public'::regnamespace
  ),
  painel as (
    select pg_get_viewdef(to_regclass('public.valor_estoque')) as definicao
  )
select migration, case when aplicada then 'sim' else 'NÃO' end as aplicada
  from (values
    ('0001_init.sql',
      to_regclass('public.eventos_sync') is not null),
    ('0002_venda_manual.sql',
      exists (select from funcoes where nome = 'registrar_venda_manual')),
    ('0003_hardening_venda_manual.sql',
      exists (select from funcoes where nome = 'registrar_venda_manual' and opcoes is not null)),
    ('0004_mercado_livre.sql',
      exists (select from colunas where nome = 'contas_canal.escopos')),
    ('0005_valor_estoque_preco_venda.sql',
      exists (select from funcoes where nome = 'importar_anuncio_mercado_livre')
      and exists (select from colunas where nome = 'valor_estoque.pecas_sem_preco')),
    ('0006_chaves_por_vendedor.sql',
      exists (select from pg_constraint where conname = 'pedidos_user_id_canal_id_externo_key')
      and not has_table_privilege('authenticated', to_regclass('public.pedidos'), 'delete')),
    ('0007_confirmar_pausa_manual.sql',
      exists (select from funcoes where nome = 'confirmar_pausa_manual')),
    ('0008_juntar_pecas.sql',
      exists (select from funcoes where nome = 'juntar_pecas')),
    ('0009_valor_estoque_bigint.sql',
      (select definicao ~ 'quantidade\)?::bigint \* preco' from painel)),
    ('0010_permissoes_tabelas.sql',
      has_table_privilege('authenticated', to_regclass('public.produtos'), 'select')
      and has_column_privilege('authenticated', to_regclass('public.eventos_sync'), 'acao', 'insert')
      and has_table_privilege('authenticated', to_regclass('public.valor_estoque'), 'select')),
    ('0011_valor_estoque_so_ativos.sql',
      exists (select from colunas where nome = 'valor_estoque.pecas_pausadas')),
    ('0012_sem_duplicatas.sql',
      to_regclass('public.contas_canal_um_mercado_livre_idx') is not null
      and to_regclass('public.anuncios_um_enjoei_por_peca_idx') is not null),
    ('0013_salvar_peca.sql',
      exists (select from funcoes where nome = 'salvar_peca')),
    ('0014_sem_preco_so_em_estoque.sql',
      (select definicao ~ 'preco_centavos IS NULL\)? AND \(?p\.quantidade > 0' from painel)),
    ('0015_foto_do_anuncio.sql',
      exists (select from colunas where nome = 'anuncios.foto_url')
      and exists (select from funcoes where nome = 'importar_anuncio_mercado_livre' and 'p_foto_url' = any (parametros))),
    ('0016_base_sincronizacao.sql',
      to_regclass('public.sincronizacao_conta') is not null
      and exists (select from colunas where nome = 'anuncios.criado_em')
      and (select count(*) = 3 from funcoes
            where nome in ('registrar_venda_manual', 'juntar_pecas', 'salvar_peca') and codigo ~ 'agendar_pausas')),
    ('0017_baixa_vendas_mercado_livre.sql',
      exists (select from colunas where nome = 'pedidos.quantidade_baixada')
      and (select count(*) = 3 from funcoes
            where nome in ('registrar_venda_mercado_livre', 'marcar_venda_cancelada', 'limpar_erro_ao_reconectar'))),
    ('0018_escolha_vendas_baixa.sql',
      exists (select from colunas where nome = 'sincronizacao_conta.vendas_desde')
      and to_regclass('public.ponto_baixa_loja') is not null
      and exists (select from funcoes where nome = 'ligar_baixa_vendas' and codigo ~ 'ponto_baixa_loja.*excluded\.vendas_desde')
      and exists (select from funcoes where nome = 'ligar_baixa_vendas' and codigo ~ 'not s.vendas_ativas')
      and exists (select from funcoes where nome = 'registrar_venda_mercado_livre' and codigo ~ 'antes_do_corte')
      and exists (select from funcoes where nome = 'configurar_sincronizacao' and codigo ~ 'ligar_pela_escolha')
      and to_regclass('public.controle_aviso_ml') is not null
      and exists (select from funcoes where nome = 'reservar_aviso_pedido' and codigo ~ '15 seconds' and codigo ~ 'quantidade < 30' and codigo ~ 'loja_id = p_loja_id')),
    ('0019_religar_anuncios_reconectar.sql',
      exists (select from colunas where nome = 'anuncios.loja_id')
      and exists (select from funcoes where nome = 'guardar_loja_dos_anuncios' and codigo ~ 'user_id = old.user_id')
      and exists (select from funcoes where nome = 'religar_anuncios_da_loja' and codigo ~ 'user_id = new.user_id' and codigo ~ 'loja_id = new.id_externo')
      and exists (select from funcoes where nome = 'trocar_loja_dos_anuncios' and codigo ~ 'user_id = new.user_id' and codigo ~ 'loja_id = old.id_externo' and codigo ~ 'loja_id = new.id_externo')
      and exists (select from funcoes where nome in ('importar_anuncio_mercado_livre', 'importar_anuncio_mercado_livre_base') and codigo ~ 'loja_id')),
    ('0020_ocorrencias_pausa.sql',
      to_regclass('public.ocorrencias_pausa') is not null
      and exists (select from funcoes where nome = 'reservar_pausa')),
    ('0021_alertas_pausa_email.sql',
      to_regclass('public.preferencias_notificacao') is not null
      and to_regclass('public.entregas_alerta_pausa') is not null
      and exists (select from funcoes where nome = 'preparar_alerta_pausa'))
  ) as conferencia (migration, aplicada)
 order by migration;
