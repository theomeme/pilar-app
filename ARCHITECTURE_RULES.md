# Regras de arquitetura · Pilar

Lidas pelo PR Guard a cada PR, sempre da branch `main`. `MUST` quebrado bloqueia o merge. `SHOULD` quebrado vira aviso. Fonte: [CLAUDE.md](CLAUDE.md).

## Dados e Supabase

- **ARQ-001 (MUST)** Toda tabela nova tem `user_id` e RLS habilitada com política que limita o vendedor aos próprios dados.
- **ARQ-002 (MUST)** Migration já mergeada em `supabase/migrations/` nunca é editada. Mudança vira arquivo novo com o próximo número (`0003_...sql`).
- **ARQ-003 (MUST)** Operações que precisam ser atômicas (baixar estoque e pausar anúncios, por exemplo) ficam numa função SQL, não em várias chamadas seguidas do cliente.
- **ARQ-004 (MUST)** No servidor, use `createClient` de `@/lib/supabase/server`. No navegador, `@/lib/supabase/client`. Nada de criar cliente Supabase direto com `@supabase/supabase-js`, fora o da ARQ-006, e nada de chave secreta (`sb_secret_` ou service role) em código que roda no navegador.
- **ARQ-005 (MUST)** Mutações pedidas pelo vendedor ficam em Server Actions (`actions.ts` ao lado da página). Elas retornam `{ erro }` ou `{ ok }` e chamam `revalidatePath`. As da rotina da ARQ-006 partem de `src/lib/sincronizacao/`.
- **ARQ-006 (MUST)** A rotina que roda sem vendedor logado usa o cliente de `src/lib/supabase/sincronizacao.ts`, que ignora a RLS. Só `src/lib/sincronizacao/` e as rotas de webhook e processamento importam esse arquivo, e um teste garante isso.
- **ARQ-007 (MUST)** Com o cliente da ARQ-006, toda consulta aos dados de uma conta filtra por `user_id`, inclusive dentro das funções SQL que ele chama. Só duas dispensam o filtro, porque são elas que descobrem a conta: a lista da rotina agendada e a busca por `id_externo` no webhook.

## Domínio

- **ARQ-010 (MUST)** Dinheiro é sempre inteiro em centavos (`*_centavos`). Conversão só na borda, com `reais()`, `paraCentavos()` e `centavosParaCampo()` de `src/lib/dinheiro.ts`. Nada de `float` ou `numeric` com casas decimais para valores.
- **ARQ-011 (MUST)** Quantidade e custo vivem em `produtos`, nunca em `anuncios`.
- **ARQ-012 (MUST)** Tokens OAuth em `contas_canal` são guardados criptografados. Nunca em texto puro, nunca em log.
- **ARQ-013 (MUST)** Toda ação de sincronização (pausar, alertar, reenviar) grava um evento em `eventos_sync`.
- **ARQ-014 (SHOULD)** Webhooks só registram e enfileiram. Processamento pesado fica no worker.

## Convenções

- **ARQ-020 (SHOULD)** Nomes do domínio em português (tabelas, colunas, funções, variáveis, rotas). Termos do framework continuam em inglês.
- **ARQ-021 (SHOULD)** Textos de tela em pt-BR, curtos e diretos.
- **ARQ-022 (SHOULD)** Estilos reusam as classes de `src/components/estilos.ts` e têm variante `dark:`.
- **ARQ-023 (MUST)** Nenhum segredo commitado. Variável nova aparece em `.env.example` sem valor real.
