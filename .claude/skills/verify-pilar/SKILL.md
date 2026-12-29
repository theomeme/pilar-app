---
name: verify-pilar
description: Sobe o Pilar (Next.js + Supabase local no Docker) e dirige a interface web como um vendedor faria, com login real pelo link do e-mail, para provar que uma mudança funciona (catálogo de peças, venda no Enjoei, painel de estoque). Use antes de dizer que uma mudança de tela, Server Action, migration ou regra de estoque está pronta.
---

# verify-pilar

O Pilar tem uma única superfície: a interface web (Next.js App Router) em que o vendedor entra por link no e-mail, cadastra peças e registra vendas. Esta skill sobe uma instância isolada só para verificação, dirige essa interface com Playwright e guarda evidências. Não há CLI nem API pública; os webhooks de Mercado Livre e Amazon ainda não existem.

Todos os caminhos abaixo são relativos à raiz do repositório. Os scripts ficam em `.claude/skills/verify-pilar/scripts/` (chamado de `$S` abaixo).

```bash
S=.claude/skills/verify-pilar/scripts
```

## Launch

```bash
$S/iniciar.sh
```

- Pré-requisitos: Docker rodando, Node 20+, Playwright (veja Gotchas). O Supabase CLI vem por `npx supabase`.
- Sobe o Supabase local com `npx supabase start` (Postgres, Auth, PostgREST e Mailpit, conforme `supabase/config.jsonc`). Num banco vazio, isso aplica `supabase/migrations/*.sql` em ordem. Não há seed: cada jornada cria o próprio vendedor e as próprias peças.
- Roda `npm ci` se não houver `node_modules`, depois `next dev -p 3100` com `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` e `NEXT_PUBLIC_SITE_URL=http://localhost:3100` vindos do Supabase local, com `LOGIN_COM_CODIGO=1` para a tela oferecer o código e com `SUPABASE_SECRET_KEY`, `SUPABASE_SYNC_KEY`, `SYNC_SECRET`, `SYNC_VENDAS` e `SYNC_PAUSA` vazias, para a verificação local não usar chaves do `.env.local` nem sincronizar contas. O `.env.local` do vendedor não é lido para essas chaves nem alterado.
- Pronto quando imprime `Pilar pronto em http://localhost:3100`. Isso significa que a tela `/login` renderizou com o botão "Receber link de acesso", e não só que a porta respondeu. A primeira compilação leva de 10 a 30 s, e o primeiro `supabase start` baixa as imagens Docker (alguns minutos).
- O estado da execução fica em `.verify/estado/`: pid, URL, `supabase.env`, `next.log` e `supabase-start.log`.
- Recusa subir se já houver uma instância de verificação, se a porta 3100 estiver ocupada ou se houver outro `next dev` nesta mesma pasta (os dois disputariam o `.next/`). Para rodar ao lado do `npm run dev` do vendedor, use outro checkout ou worktree.

## Doctor

```bash
$S/doctor.sh
```

Somente leitura. Mostra o commit e confere: o `next dev` iniciado por nós está vivo; `/login` renderiza; `/painel` sem sessão redireciona; o Supabase Auth está saudável; a função `registrar_venda_manual` está exposta (migrations aplicadas); o Mailpit responde. Sai com código 1 se algo falhar. Rode sempre que algo parecer estranho, antes de concluir que o app tem um bug.

## Drive

Dirija só pela interface, com Playwright e os utilitários de `$S/lib.cjs`:

- `entrar(pagina, env, email)` faz o login real: preenche "E-mail", clica em "Receber link de acesso", lê o e-mail no Mailpit (`/api/v1/search`) e abre o link no mesmo contexto do navegador. O fluxo é PKCE, então o link só funciona no navegador que o pediu. Termina em `/painel`.
- `emailDeTeste()` gera `verifica+<timestamp>@pilar.test`. Cada execução usa um vendedor novo e o RLS isola os dados, então não é preciso resetar o banco.
- `criarRegistro(pasta, pagina).passo(nome, observado)` salva screenshot e snapshot ARIA numerados.
- `consultar(env, "produtos?titulo=eq.X&select=...")` lê o banco pelo PostgREST com a chave de serviço. Use só para conferir efeitos, nunca para criar ou mudar dados.

Seletores estáveis (nomes acessíveis da interface, em pt-BR):

| Onde | Seletor |
| --- | --- |
| Menu | `getByRole("link", { name: "Painel" })`, `getByRole("link", { name: "Peças", exact: true })`, botão `Sair` |
| Login | `getByLabel("E-mail")`, botão `Receber link de acesso`, texto `Enviamos um link de acesso para {e-mail}.`; `getByLabel("Código")`, botão `Entrar`, link `Já tenho um código` |
| Lista de peças | link `Nova peça`; cada peça é um link com o título, e o selo `N em estoque` ou `Vendida` |
| Formulário da peça | `getByLabel("Título")`, `"SKU (opcional)"`, `"Quantidade"`, `"Custo (R$)"`, `"Link do anúncio no Enjoei"`; botão `Salvar peça` (nova) ou `Salvar alterações` (ficha) |
| Venda no Enjoei | título `Vendeu no Enjoei?`, `getByLabel("Preço de venda (R$)")`, botão `Vendi no Enjoei` |
| Painel | textos `Valor do estoque (custo)`, `R$ X,XX`, `1 peça em estoque` ou `N peças em estoque` |
| Ficha da peça | botão `Excluir peça` (abre diálogo com `Cancelar` e `Excluir`); seção `Anúncios` com canal e `Ativo`/`Pausado`/`Encerrado`, ou `Sem anúncio` |

Jornada pronta, que cobre login, cadastro, painel, venda e efeitos no banco:

```bash
node $S/jornada-venda-enjoei.cjs
```

Para outra feature, copie esse arquivo e siga a receita do arquivo correspondente em `features/`.

## Evidence

- As evidências ficam em `.verify/evidencias/<feature>-<carimbo>/` (no `.gitignore`), com `NN-passo.png`, `NN-passo.aria.txt`, `resumo.json` (e-mail, peça, passos, linhas do banco e resultado) e `falha.png` se algo quebrar.
- Padrão de prova:
  - Siga o caminho real do vendedor: login pelo link do e-mail e cliques na interface. Nunca insira linhas direto no banco nem chame Server Actions ou RPC fora da tela para "montar" o cenário.
  - Capture a ação e o estado resultante (antes e depois), não só a tela final.
  - Confira os efeitos colaterais por fora do app com `consultar`: `produtos.quantidade`, `anuncios.status`, `pedidos` e `eventos_sync`.
  - Confirme a persistência recarregando a página ou vendo em outra tela (lista ou painel).
  - Mocks só onde já existe fronteira de produção. Hoje o único é o e-mail: o Mailpit captura em vez de enviar. Não há chamada real ao Enjoei, ao Mercado Livre nem à Amazon.

## Cleanup

```bash
$S/encerrar.sh
```

Mata só o grupo de processos do `next dev` que `iniciar.sh` criou (pelo pid salvo, nunca pelo nome). Para o Supabase local só se foi `iniciar.sh` que o subiu; se já estava rodando, deixa como estava. Apaga `.verify/estado/` e preserva `.verify/evidencias/`. Os dados ficam no volume Docker do Supabase local; para zerar, use `npx supabase db reset`, mas só se esse banco local for descartável para você. Rode a limpeza também depois de uma tentativa que falhou.

## Helpers

| Script | Uso |
| --- | --- |
| `$S/iniciar.sh` | Sobe o Supabase local e o app na porta 3100 (`PILAR_VERIFY_PORT` troca a porta, mas a nova URL de callback também precisa entrar em `additional_redirect_urls` no `supabase/config.jsonc`). |
| `$S/doctor.sh` | Checagem somente leitura. |
| `$S/jornada-venda-enjoei.cjs` | Jornada completa com evidências (`node $S/jornada-venda-enjoei.cjs`). |
| `$S/lib.cjs` | `lerEstado`, `abrirNavegador`, `entrar`, `emailDeTeste`, `criarRegistro`, `pastaEvidencias`, `consultar`, `afirmar`. |
| `$S/encerrar.sh` | Derruba o que foi iniciado e mantém as evidências. |

## Gotchas

- **Playwright não é dependência do projeto.** Se `lib.cjs` disser que não o encontrou, rode `npm i --no-save playwright && npx playwright install chromium`. Não adicione o pacote ao `package.json` só para verificar.
- **O link do e-mail é de uso único e vale para um navegador.** Peça um novo para cada contexto. O limite local é de 100 e-mails por hora (`auth.rate_limit.email_sent`).
- **Imagens Docker em rede restrita** (por exemplo, a nuvem do Claude): se o `supabase start` falhar ao baixar `gotrue`, `postgrest` ou `kong`, baixe de `docker.io/supabase/gotrue`, `docker.io/postgrest/postgrest` e `mirror.gcr.io/library/kong` e marque cada uma com `docker tag` como `public.ecr.aws/supabase/<nome>:<versão>`, com a versão que o erro mostra. Se o daemon não estiver rodando num container, `dockerd &` resolve.
- Mudou uma migration? `supabase start` não reaplica migrations num banco que já existe. Use `npx supabase migration up` ou, se o banco local for descartável, `npx supabase db reset`.
- Veja os Gotchas de cada arquivo em `features/`.
