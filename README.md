# Pilar · Aplicativo

O Pilar ajuda vendedores de peças únicas a controlar o catálogo e o valor do estoque. O objetivo é evitar que a mesma peça seja vendida duas vezes quando aparece em mais de um marketplace.

[Lista de espera](https://a3-kickoff-landpage.pages.dev/) · [Landing page](https://github.com/theomeme/pilar-landpage) · [Plano do MVP](https://claude.ai/artifact/X5aZKPn4G2WM9h9NLGjvip)

## Estado do produto

| Área | Disponível no MVP |
| --- | --- |
| Acesso | Login por link ou código enviado ao e-mail do vendedor |
| Catálogo | Cadastro, edição e exclusão de peças com título, SKU, quantidade e custo unitário |
| Enjoei | Vínculo com o anúncio e registro manual da venda |
| Painel | Quantidade de peças e valor total do estoque a preço de venda |
| Mercado Livre | Conexão da conta e importação dos anúncios |
| Avisos | Sino com os anúncios que o vendedor precisa pausar depois que a peça sai do estoque |
| Peças repetidas | Junção da peça importada com a que o vendedor já tinha cadastrado, para ficar um estoque só |

**Em desenvolvimento** · Amazon, processamento automático de vendas e pausa de anúncios nos outros canais. A [demonstração pública](https://a3-kickoff-landpage.pages.dev/#como-funciona) usa dados de exemplo.

## Como uma venda altera o estoque

Ao selecionar **Vendi no Enjoei**, o aplicativo chama a função [`registrar_venda_manual`](supabase/migrations/0002_venda_manual.sql) no PostgreSQL. Em uma única transação, ela baixa uma unidade e grava o pedido. Se o saldo chegar a zero, a função marca o anúncio vinculado como pausado no banco e registra eventos para os demais anúncios ativos da peça.

Esses eventos ficam na tabela `eventos_sync`. A execução da pausa nos marketplaces ainda depende das integrações externas. Até lá, o sino do cabeçalho lista os anúncios ativos de peças sem estoque. O vendedor pausa no canal e toca em **Já pausei**, que chama a função [`confirmar_pausa_manual`](supabase/migrations/0007_confirmar_pausa_manual.sql). Se uma nova importação encontrar o anúncio ativo, o aviso volta.

## Ambiente de desenvolvimento

O aplicativo usa **Next.js 15** com App Router, **React 19**, **TypeScript** e **Tailwind CSS 4**. O Supabase fornece autenticação e banco PostgreSQL.

### 1. Instale as dependências

Use Node.js com npm e um projeto Supabase de desenvolvimento.

```sh
git clone https://github.com/theomeme/pilar-app.git
cd pilar-app
npm ci
```

### 2. Prepare o Supabase

Em um projeto novo, execute as migrações no SQL Editor nesta ordem.

1. [0001_init.sql](supabase/migrations/0001_init.sql) cria as tabelas, as políticas de acesso por vendedor e a visão `valor_estoque`.
2. [0002_venda_manual.sql](supabase/migrations/0002_venda_manual.sql) cria a função que registra a venda e atualiza o saldo.
3. [0003_hardening_venda_manual.sql](supabase/migrations/0003_hardening_venda_manual.sql) reforça essa função: sessão obrigatória, valores não negativos e filtro pelo vendedor.
4. [0004_mercado_livre.sql](supabase/migrations/0004_mercado_livre.sql) prepara a conexão da conta do Mercado Livre.
5. [0005_valor_estoque_preco_venda.sql](supabase/migrations/0005_valor_estoque_preco_venda.sql) grava a importação atômica e passa o valor do estoque para preço de venda × quantidade.
6. [0006_chaves_por_vendedor.sql](supabase/migrations/0006_chaves_por_vendedor.sql) prende cada referência e cada número de venda ao vendedor da linha e protege o histórico de vendas e eventos.
7. [0007_confirmar_pausa_manual.sql](supabase/migrations/0007_confirmar_pausa_manual.sql) cria a função do botão **Já pausei**, que marca o anúncio como pausado e conclui os eventos pendentes dele.
8. [0008_juntar_pecas.sql](supabase/migrations/0008_juntar_pecas.sql) cria a função que junta duas peças numa só, com um estoque e todos os anúncios.
9. [0009_valor_estoque_bigint.sql](supabase/migrations/0009_valor_estoque_bigint.sql) calcula o valor do estoque em `bigint`, para que um anúncio de preço e quantidade altos não derrube o total.
10. [0011_valor_estoque_so_ativos.sql](supabase/migrations/0011_valor_estoque_so_ativos.sql) tira do valor do estoque as peças sem anúncio ativo e conta quantas ficaram de fora. O painel depende dela.

Por último, execute [0010_permissoes_tabelas.sql](supabase/migrations/0010_permissoes_tabelas.sql), que libera as tabelas e a visão `valor_estoque` para o vendedor logado. O Supabase não faz mais isso sozinho, e a `0005` recria a visão sem essa permissão.

Em **Authentication → URL Configuration → Redirect URLs**, adicione `http://localhost:3000/auth/callback` para permitir o retorno após o login.

Em **Authentication → Emails**, cole [acesso.html](supabase/templates/acesso.html) nos modelos **Magic link** e **Confirm signup**, para que o e-mail traga o código além do link.

### 3. Configure o ambiente local

Crie `.env.local` na raiz do projeto e preencha as variáveis com os valores do seu ambiente de desenvolvimento.

```dotenv
NEXT_PUBLIC_SITE_URL=http://localhost:3000
NEXT_PUBLIC_SUPABASE_URL=https://seu-projeto.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=sua_chave_anon
```

Para exercitar a conexão com o Mercado Livre sem chamar a API, acrescente também `ML_MOCK=1` e uma `ML_TOKEN_KEY` com 32 bytes em base64. As demais variáveis do Mercado Livre estão em `.env.example`, sem valor real.

### 4. Inicie o aplicativo

```sh
npm run dev
```

Abra [localhost:3000](http://localhost:3000) e solicite o link de acesso. Para conferir o fluxo, cadastre uma peça com uma unidade, custo de R$ 35,90 e um link do Enjoei. Registre a venda na ficha da peça. O painel deve exibir uma unidade a menos. Sem preço de venda, essa peça fica de fora do total.

## Comandos

| Comando | Finalidade |
| --- | --- |
| `npm run dev` | Iniciar o servidor de desenvolvimento |
| `npm run lint` | Verificar o código com ESLint |
| `npm run typecheck` | Validar os tipos sem gerar arquivos de saída |
| `npm test` | Rodar os testes automatizados |
| `npm run build` | Gerar a versão de produção |
| `npm start` | Servir a versão gerada pelo build |

## Organização do código

- [src/app/](src/app/) reúne as rotas, o login, o painel e as ações de catálogo.
- [src/components/](src/components/) contém os formulários de peças e vendas.
- [src/lib/](src/lib/) concentra os clientes do Supabase e a conversão entre reais e centavos.
- [supabase/migrations/](supabase/migrations/) mantém o histórico do esquema e das funções do banco.

## Licença

© 2026 Theodoro Mimura. Software proprietário, com todos os direitos reservados. O código está disponível publicamente para consulta. Consulte os [termos de uso](LICENSE).
