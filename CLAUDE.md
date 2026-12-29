# CLAUDE.md

Guia para o Claude (e para quem mais contribuir) trabalhar no **Pilar**: gerenciador multicanal para vendedores de peça única (brechós, usados, colecionáveis) no Mercado Livre, Amazon e Enjoei. Promessa central: **nunca vender a mesma peça duas vezes**.

- Plano do MVP 1: https://claude.ai/artifact/X5aZKPn4G2WM9h9NLGjvip
- Arquitetura e como rodar localmente: [README.md](README.md)
- A landing page com lista de espera fica em outro repositório.

## Comandos

```bash
npm install
npm run dev        # http://localhost:3000
npm run typecheck  # tsc --noEmit
npm run lint
npm test           # vitest
npm run build
```

Antes de abrir um PR, rode `typecheck`, `lint` e `test` (e `build` quando mexer em rotas ou config).

Para provar que uma mudança funciona na tela, use a skill `verify-pilar` (`.claude/skills/verify-pilar/`): ela sobe o Supabase local no Docker (`supabase/config.jsonc`) e dirige o app como um vendedor, com login pelo link do e-mail.

Variáveis de ambiente: copie `.env.example` para `.env.local`. Nunca commite segredos.

## Stack

- Next.js (App Router) + TypeScript + Tailwind v4, alias `@/*` para `src/*`.
- Supabase: Postgres + login por link no e-mail (`@supabase/ssr`).
- Sincronização: fila no próprio Postgres e agendamento pelo Supabase Cron ([como ligar](README.md#sincronização-automática)).
- Próximas etapas: Vercel (deploy), Resend (alertas por e-mail).

## Convenções

- **Português em tudo que é do domínio:** nomes de tabelas, colunas, funções, variáveis, rotas e textos de tela (`produtos`, `anuncios`, `paraCentavos`, `/pecas`). Termos técnicos do framework continuam em inglês.
- **Textos para o usuário** em pt-BR, curtos e diretos (ex.: "Dê um título para a peça.").
- **Dinheiro sempre em centavos inteiros** (`*_centavos`). Converta só na borda com `reais()`, `paraCentavos()` e `centavosParaCampo()` de `src/lib/dinheiro.ts`.
- **Estilos:** reuse as classes de `src/components/estilos.ts` (`campo`, `botao`, `cartao`, `selo`, `titulo`...) e as cores por papel de `src/app/globals.css` (`bg-superficie`, `text-suave`, `text-erro`...), que já trocam no tema escuro. Use `dark:` só para o que não é cor.
- **Supabase:**
  - No servidor, use `createClient` de `@/lib/supabase/server`; no navegador, `@/lib/supabase/client`. A rotina sem vendedor logado (`src/lib/sincronizacao/`) usa `@/lib/supabase/sincronizacao`, que ignora a RLS: filtre toda consulta por `user_id`.
  - Mutações pedidas pelo vendedor ficam em Server Actions (`actions.ts` ao lado da página), que retornam `{ erro }` ou `{ ok }` e chamam `revalidatePath`.
  - Toda tabela tem `user_id` e **RLS** para o vendedor ver só os próprios dados. Tabela nova sem RLS não entra.
  - Tabela ou view nova, ou recriada, leva na mesma migration um `grant` para `authenticated`, só com o que o app usa. O Supabase não libera mais sozinho, e quem confere é `src/testes/permissoes.test.ts`.
  - Operações que precisam ser atômicas (ex.: baixar estoque e pausar anúncios) vão em função SQL (`registrar_venda_manual`, `salvar_peca`), não em várias chamadas do cliente.
- **Migrations:** arquivos novos e numerados em `supabase/migrations/` (`0003_...sql`). Nunca edite uma migration já mergeada; crie outra. Comente o porquê em português. Cada uma ganha uma linha em `supabase/conferir.sql` e entra no staging e em produção antes do merge ([passo a passo](README.md#como-aplicar-uma-migration)).

## Modelo de domínio

- `produtos` é a peça: **quantidade e custo vivem aqui**, não nos anúncios.
- `anuncios` liga um produto a um canal (`mercado_livre`, `amazon`, `enjoei`). No Enjoei guardamos só o link e o preço que o vendedor informa (não há API pública).
- `contas_canal` guarda as contas conectadas; tokens OAuth **sempre criptografados**, nunca em texto puro (LGPD).
- `pedidos` registra vendas; `eventos_sync` é o log de cada ação de sincronização (pausar, alertar, reenviar).
- View `valor_estoque`: preço de venda × quantidade. Peças em estoque sem preço de venda ficam de fora do total e são contadas em `pecas_sem_preco`. Peças com estoque e anúncio, mas nenhum ativo, também ficam de fora e são contadas em `pecas_pausadas`.

Regra de ouro da sincronização: venda em um canal baixa o estoque do produto e, se zerar, pausa os anúncios ativos nos outros canais (no Enjoei, alerta o vendedor para pausar à mão). Toda ação gera um evento em `eventos_sync` e pode ser reenviada. Função SQL que zera o estoque chama `agendar_pausas`, para a regra não variar conforme o caminho da venda.

## Integrações (planejadas)

- **Mercado Livre:** OAuth 2.0 (token de ~6 h, renovar automaticamente), webhooks de pedidos e itens; pausar = status pausado ou quantidade zero. Precisa de URL pública com HTTPS, então chega junto com o deploy na Vercel.
- **Amazon SP-API:** só vendas próprias (FBM); FBA fica fora do MVP. Zerar oferta pela Listings Items API.
- **Rede de segurança:** conferência a cada 5 a 10 min dos pedidos recentes, para não perder venda se um webhook falhar.
- Webhooks só registram e enfileiram; o processamento pesado fica no worker.

## Fora do MVP 1

Nota fiscal, etiquetas e frete, Shopee, criação ou edição de anúncios, precificação, app nativo.

## Git

- Commits e PRs em português, descrevendo o que muda para o vendedor.
- Branch padrão: `main`. Trabalhe em branch e abra PR; não faça push direto na `main`.
- O código é proprietário (veja `LICENSE`).
