<a id="readme-top"></a>

<div align="center">

<a href="https://pilar-app.vercel.app">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/imagens/logo-escuro.svg">
    <img src="docs/imagens/logo-claro.svg" alt="Logotipo do Pilar" width="76" height="76">
  </picture>
</a>

<h1>Pilar</h1>

Controle de estoque para quem vende peças únicas em mais de um canal.<br>
**O objetivo é nunca vender a mesma peça duas vezes.**

[![CI][ci-selo]][ci-url]
[![Licença: proprietária][licenca-selo]][licenca-url]
[![Status: MVP em desenvolvimento][status-selo]][status-url]

[**Abrir o app**](https://pilar-app.vercel.app) ·
[Simular uma venda](https://a3-kickoff-landpage.pages.dev/#como-funciona) ·
[Lista de espera](https://a3-kickoff-landpage.pages.dev/#lista) ·
[Relatar um problema](https://github.com/theomeme/pilar-app/issues/new)

</div>

<details>
  <summary>Índice</summary>
  <ol>
    <li>
      <a href="#sobre-o-projeto">Sobre o projeto</a>
      <ul>
        <li><a href="#o-que-já-funciona">O que já funciona</a></li>
        <li><a href="#feito-com">Feito com</a></li>
      </ul>
    </li>
    <li><a href="#como-uma-venda-altera-o-estoque">Como uma venda altera o estoque</a></li>
    <li>
      <a href="#como-rodar-localmente">Como rodar localmente</a>
      <ul>
        <li><a href="#pré-requisitos">Pré-requisitos</a></li>
        <li><a href="#instalação">Instalação</a></li>
        <li><a href="#variáveis-de-ambiente">Variáveis de ambiente</a></li>
        <li><a href="#e-mail-de-acesso">E-mail de acesso</a></li>
        <li><a href="#sincronização-automática">Sincronização automática</a></li>
        <li><a href="#comandos">Comandos</a></li>
      </ul>
    </li>
    <li><a href="#uso">Uso</a></li>
    <li>
      <a href="#arquitetura">Arquitetura</a>
      <ul>
        <li><a href="#modelo-de-dados">Modelo de dados</a></li>
        <li><a href="#organização-do-código">Organização do código</a></li>
        <li><a href="#proteção-dos-dados">Proteção dos dados</a></li>
      </ul>
    </li>
    <li><a href="#próximos-passos">Próximos passos</a></li>
    <li>
      <a href="#como-contribuir">Como contribuir</a>
      <ul>
        <li><a href="#como-aplicar-uma-migration">Como aplicar uma migration</a></li>
      </ul>
    </li>
    <li><a href="#licença">Licença</a></li>
    <li><a href="#contato">Contato</a></li>
    <li><a href="#agradecimentos">Agradecimentos</a></li>
  </ol>
</details>

## Sobre o projeto

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/imagens/painel-escuro.png">
  <img src="docs/imagens/painel-claro.png" alt="Painel do Pilar com o valor do estoque, os canais de venda e as peças recentes">
</picture>
<p align="center"><sub>Painel do Pilar com dados fictícios.</sub></p>

Um brechó costuma ter uma unidade de cada peça e anunciar essa unidade em mais de um lugar. Se ela é vendida em um canal e o anúncio continua ativo em outro, a mesma peça pode ser vendida de novo.

No Pilar, a quantidade fica na peça, e não no anúncio. Cada peça é ligada aos seus anúncios no Mercado Livre e no Enjoei. Quando o estoque zera, o app mostra quais anúncios ainda precisam ser pausados.

### O que já funciona

| Área | O que o vendedor faz |
| --- | --- |
| Acesso | Entra sem senha, por link ou código enviado ao e-mail |
| Catálogo | Cadastra, edita, exclui, busca e filtra peças com título, SKU, quantidade e custo unitário |
| Mercado Livre | Conecta a conta e importa os anúncios ativos e pausados, com a foto |
| Enjoei | Vincula o link e o preço do anúncio à peça e registra a venda à mão |
| Painel | Vê quantas peças tem e quanto vale o estoque a preço de venda |
| Baixa automática | Liga em **Canais**, e cada venda paga no Mercado Livre desconta o estoque da peça. Depende [desta configuração](#sincronização-automática) |
| Avisos | Recebe no sino os anúncios que precisa pausar quando a peça sai do estoque e as vendas do Mercado Livre canceladas ou sem estoque |
| Peças repetidas | Junta a peça importada com a que já tinha cadastrado, para ficar um estoque só |
| Conta | Dá o nome da loja e escolhe o tema claro, escuro ou o do sistema |

**A pausa no Mercado Livre pode ser automática.** Quando a peça fica sem estoque, a ficha acompanha a confirmação. Para o Enjoei e para as pendências do Mercado Livre, abra o anúncio pelo Pilar e confirme com **Já pausei**.

### Feito com

[![Next.js 15][next-selo]][next-url]
[![React 19][react-selo]][react-url]
[![TypeScript 5][typescript-selo]][typescript-url]
[![Tailwind CSS 4][tailwind-selo]][tailwind-url]
[![Supabase][supabase-selo]][supabase-url]
[![Vercel][vercel-selo]][vercel-url]

<p align="right">(<a href="#readme-top">voltar ao topo</a>)</p>

## Como uma venda altera o estoque

O botão **Vendi no Enjoei** chama a função [`registrar_venda_manual`](supabase/migrations/0016_base_sincronizacao.sql) no PostgreSQL. Em uma única transação, ela baixa uma unidade e grava o pedido. Se era a última unidade, também marca o anúncio do Enjoei como pausado e registra um evento para cada outro anúncio da peça que possa estar no ar. Se algo falhar, nada é gravado.

```mermaid
flowchart TD
    enjoei["Vendi no Enjoei"] --> baixa["Baixa o estoque<br/>e grava o pedido"]
    ml["Venda paga<br/>no Mercado Livre"] --> baixa
    baixa -- Estoque zerou --> sino["O sino mostra<br/>o que pausar"]
    baixa -- Ainda há estoque --> ativos["Anúncios<br/>seguem ativos"]
    sino --> pausa["Vendedor pausa<br/>e confirma"]
```

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/imagens/aviso-escuro.png">
    <img src="docs/imagens/aviso-claro.png" alt="Aviso do sino: a bolsa de couro caramelo está sem estoque, mas o anúncio no Mercado Livre continua ativo. Botões Abrir anúncio e Já pausei" width="424">
  </picture>
</p>

O sino lista todo anúncio ativo de peça sem estoque. O botão **Já pausei** chama a função [`confirmar_pausa_manual`](supabase/migrations/0007_confirmar_pausa_manual.sql), que marca o anúncio como pausado e conclui o evento. Se uma nova importação do Mercado Livre encontrar o anúncio ainda ativo, o aviso volta.

Com a [baixa automática](#sincronização-automática) ligada, cada venda paga no Mercado Livre chama a função [`registrar_venda_mercado_livre`](supabase/migrations/0017_baixa_vendas_mercado_livre.sql), que desconta a quantidade vendida. Cada item de um pedido conta uma vez só, mesmo que o aviso chegue repetido. Contam as vendas feitas depois que o anúncio entrou no Pilar, porque as anteriores já estavam fora da quantidade importada. Se o vendedor ligou a baixa só a partir de agora, as vendas anteriores a esse corte também ficam de fora. Se faltar estoque para a venda, ou se ela for cancelada, o sino pede para o vendedor conferir: o Pilar não devolve a peça ao estoque sozinho.

<p align="right">(<a href="#readme-top">voltar ao topo</a>)</p>

## Como rodar localmente

O código é proprietário. Este passo a passo é para quem tem autorização para trabalhar no projeto. Veja a [licença](#licença).

### Pré-requisitos

- [Node.js](https://nodejs.org/) 22, a partir da 22.22.2. É a linha usada no CI. Também servem a 24, a partir da 24.15, e a 26 ou mais nova.
- Um projeto no [Supabase](https://supabase.com/) só para desenvolvimento.

### Instalação

1. Clone o repositório e instale as dependências.

   ```sh
   git clone https://github.com/theomeme/pilar-app.git
   cd pilar-app
   npm ci
   ```

2. No **SQL Editor** do Supabase, execute os arquivos de [`supabase/migrations/`](supabase/migrations/) em ordem numérica, da `0001` à `0018`. Depois execute [`conferir.sql`](supabase/conferir.sql): todas as linhas precisam dizer `sim`.

   <details>
   <summary>O que cada migration faz</summary>

   | Migration | O que muda |
   | --- | --- |
   | [`0001`](supabase/migrations/0001_init.sql) | Cria as tabelas, as políticas de acesso por vendedor e a view `valor_estoque` |
   | [`0002`](supabase/migrations/0002_venda_manual.sql) | Cria a função que registra a venda e baixa o estoque |
   | [`0003`](supabase/migrations/0003_hardening_venda_manual.sql) | Reforça essa função: sessão obrigatória, valores não negativos e filtro pelo vendedor |
   | [`0004`](supabase/migrations/0004_mercado_livre.sql) | Prepara a conexão da conta do Mercado Livre |
   | [`0005`](supabase/migrations/0005_valor_estoque_preco_venda.sql) | Cria a função que importa os anúncios e passa o valor do estoque para preço de venda × quantidade |
   | [`0006`](supabase/migrations/0006_chaves_por_vendedor.sql) | Prende cada referência e cada número de venda ao vendedor da linha e protege o histórico |
   | [`0007`](supabase/migrations/0007_confirmar_pausa_manual.sql) | Cria a função do botão **Já pausei** |
   | [`0008`](supabase/migrations/0008_juntar_pecas.sql) | Cria a função que junta duas peças numa só, com um estoque e todos os anúncios |
   | [`0009`](supabase/migrations/0009_valor_estoque_bigint.sql) | Calcula o valor do estoque em `bigint`, para preço e quantidade altos não derrubarem o total |
   | [`0010`](supabase/migrations/0010_permissoes_tabelas.sql) | Libera as tabelas e a view para o vendedor logado, o que o Supabase não faz mais sozinho |
   | [`0011`](supabase/migrations/0011_valor_estoque_so_ativos.sql) | Tira as peças pausadas do valor do estoque e conta quantas ficaram de fora |
   | [`0012`](supabase/migrations/0012_sem_duplicatas.sql) | Impede uma segunda conta do Mercado Livre por vendedor e um segundo anúncio do Enjoei por peça |
   | [`0013`](supabase/migrations/0013_salvar_peca.sql) | Cria a função que salva a peça, o link e o preço do Enjoei juntos |
   | [`0014`](supabase/migrations/0014_sem_preco_so_em_estoque.sql) | Conta em **Sem preço** só as peças em estoque |
   | [`0015`](supabase/migrations/0015_foto_do_anuncio.sql) | Guarda o endereço da foto de cada anúncio importado |
   | [`0016`](supabase/migrations/0016_base_sincronizacao.sql) | Prepara a sincronização com o Mercado Livre e pede a pausa sempre que o estoque de uma peça zera |
   | [`0017`](supabase/migrations/0017_baixa_vendas_mercado_livre.sql) | Desconta do estoque cada venda paga no Mercado Livre e avisa quando ela é cancelada ou falta estoque |
   | [`0018`](supabase/migrations/0018_escolha_vendas_baixa.sql) | Guarda o corte da baixa, inclusive depois de desconectar, e impede ligá-la sem escolher quais vendas descontar |

   Não repita a `0005` em um banco que já tem todas: ela recria `valor_estoque` com a conta antiga e sem permissão de leitura, e o painel deixa de mostrar o valor. Se isso acontecer, execute a `0014` em seguida.

   Repetir a `0002`, a `0003`, a `0008` ou a `0013` também traz de volta uma função antiga, que não pede todas as pausas. O `conferir.sql` acusa a `0016`. Execute de novo só essa função, copiada da `0016`.

   </details>

3. Em **Authentication → URL Configuration → Redirect URLs**, adicione `http://localhost:3000/auth/callback`.

4. Em **Authentication → Emails**, ative um SMTP próprio em **SMTP Settings** e cole [`acesso.html`](supabase/templates/acesso.html) nos modelos **Magic link or OTP** e **Confirm sign up**. Sem o SMTP, o plano Free não deixa editar os modelos, e o Supabase só envia para os e-mails da equipe do projeto, no máximo 2 por hora, com o link e sem o código. Para desenvolver, isso basta.

5. Copie o arquivo de exemplo e preencha as [variáveis](#variáveis-de-ambiente) que começam com `NEXT_PUBLIC_`.

   ```sh
   cp .env.example .env.local
   ```

6. Inicie o app e abra [localhost:3000](http://localhost:3000).

   ```sh
   npm run dev
   ```

**Com Docker**, `npx supabase start` substitui os passos 2 a 4: ele sobe um Supabase local com as migrations, o retorno do login e o modelo de e-mail deste repositório. Copie para o `.env.local` os valores **Project URL** e **Publishable** que o comando mostrar. Os e-mails de acesso chegam em [localhost:54324](http://localhost:54324).

### Variáveis de ambiente

| Variável | Necessária para | Valor |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Rodar o app | URL do projeto no Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Rodar o app | Chave **Publishable** do projeto. A antiga `anon` também serve |
| `NEXT_PUBLIC_SITE_URL` | Rodar o app | Endereço usado no link de acesso. Localmente, `http://localhost:3000` |
| `LOGIN_COM_CODIGO` | Mostrar o campo de código | `1` liga. Qualquer outro valor, ou a ausência, deixa o login só com o link |
| `SUPABASE_SECRET_KEY` | Limite de tentativas por IP | Chave secreta `sb_secret_...` só no servidor. Sem ela, o login segue com a chave pública |
| `ML_TOKEN_KEY` | Mercado Livre real ou simulado | Chave de 32 bytes em base64 que criptografa os tokens. Para gerar:<br>`openssl rand -base64 32` |
| `ML_MOCK` | Mercado Livre simulado | `1`. Não tem efeito em produção |
| `ML_CLIENT_ID`, `ML_CLIENT_SECRET` e `ML_REDIRECT_URI` | Mercado Livre real | Credenciais e endereço de retorno do aplicativo criado no Mercado Livre |
| `SUPABASE_SYNC_KEY` | Sincronização automática | Outra chave secreta `sb_secret_...`, diferente da do login. Só no servidor |
| `SYNC_SECRET` | Sincronização automática | Segredo que o agendamento envia. Sem ele, a rota responde 404. Para gerar:<br>`openssl rand -base64 32` |
| `SYNC_VENDAS` e `SYNC_PAUSA` | Sincronização automática | `1` libera a baixa das vendas ou a pausa dos anúncios. Antes, siga [estes passos](#sincronização-automática) |

### Comandos

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Inicia o servidor de desenvolvimento |
| `npm run lint` | Verifica o código com ESLint |
| `npm run typecheck` | Valida os tipos sem gerar arquivos |
| `npm test` | Roda os testes automatizados com Vitest |
| `npm run build` | Gera a versão de produção |
| `npm start` | Serve a versão gerada pelo build |

### E-mail de acesso

O código e o encaminhamento de IP só entram depois desta configuração. Sem `LOGIN_COM_CODIGO=1` e sem `SUPABASE_SECRET_KEY`, o app continua entrando só com o link. Faça primeiro no staging e só depois em produção. As credenciais de SMTP ficam só no Supabase: nenhuma deve ser colada no chat ou no repositório.

1. Provedor de e-mail: Resend, que já está previsto no projeto para os alertas. É preciso um domínio próprio. Use um subdomínio só para o login, como `acesso.seudominio.com.br`, e configure SPF, DKIM e DMARC.
2. Desligue o rastreamento de cliques e de abertura no provedor. O rastreamento reescreve o link e ele deixa de funcionar.
3. Crie uma credencial SMTP para cada ambiente, com permissão só de envio.
4. No Supabase, em Authentication → Emails → SMTP Settings, ative o SMTP próprio. Nome do remetente: `Pilar`.
5. Em Authentication → Emails, cole [`acesso.html`](supabase/templates/acesso.html) em **Magic link or OTP** e **Confirm sign up**, com o assunto `Seu acesso ao Pilar`.
6. Em Authentication → Sign In / Providers → Email, mantenha "Confirm email" ligado, código com 8 dígitos e validade de 3600 segundos.
7. Em Authentication → Rate Limits, deixe 30 e-mails por hora, intervalo mínimo de 60 segundos por usuário e ligue "Enable IP address forwarding". Os limites de pedir link e de verificar código ficam em 150 a cada 5 minutos por IP, como no Supabase local.
8. No Supabase, crie uma chave secreta dedicada, chamada `login-vercel`. Staging e produção usam chaves diferentes.
9. Na Vercel, defina `SUPABASE_SECRET_KEY` como variável sensível e `LOGIN_COM_CODIGO=1`, separadamente para Preview e Production, e publique de novo.

### Sincronização automática

O Mercado Livre avisa a cada pedido, e o Pilar baixa o estoque em seguida. A cada 5 minutos, uma conferência lê os pedidos que mudaram e recupera o aviso que se perdeu. O mesmo agendamento processa as pausas elegíveis do Mercado Livre quando `SYNC_PAUSA=1` e a conta ligou a opção em **Canais**.

Sem a configuração abaixo nada roda, e **Canais** não mostra a opção. Em produção, nesta ordem:

1. No DevCenter do Mercado Livre, edite o aplicativo do Pilar: ative a permissão **Vendas e envios** só para leitura, informe a URL de notificações `https://pilar-app.vercel.app/api/integracoes/mercadolivre/notificacoes` e marque o tópico `orders_v2`.
2. No Supabase, crie uma chave secreta dedicada, chamada `sync-vercel`. Na Vercel, defina `SUPABASE_SYNC_KEY` com essa chave e `SYNC_SECRET` com um segredo novo, as duas como variáveis sensíveis. Defina também `SYNC_VENDAS=1` e publique de novo.
3. No **SQL Editor** do Supabase, agende uma chamada a cada 5 minutos. Troque o segredo na segunda linha do Vault e não salve a consulta: ele não pode ir para o repositório.

   ```sql
   create extension if not exists pg_cron;
   create extension if not exists pg_net with schema extensions;

   select vault.create_secret('https://pilar-app.vercel.app/api/sincronizacao/processar', 'sincronizacao_url');
   select vault.create_secret('<SYNC_SECRET>', 'sincronizacao_segredo');

   -- Sem timeout_milliseconds, o pg_net desiste da resposta em 2 segundos.
   select cron.schedule('sincronizar', '*/5 * * * *', $$
     select net.http_post(
       url := (select decrypted_secret from vault.decrypted_secrets where name = 'sincronizacao_url'),
       headers := jsonb_build_object(
         'Content-Type', 'application/json',
         'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'sincronizacao_segredo')
       ),
       timeout_milliseconds := 60000
     );
   $$);

   -- O histórico do pg_cron não é apagado sozinho.
   select cron.schedule('limpar-historico-do-cron', '0 6 * * *', $$
     delete from cron.job_run_details where end_time < now() - interval '7 days';
   $$);
   ```

4. Espere 5 minutos e confira as respostas. O esperado é `200`. `401` quer dizer que o segredo do Vault não é o da Vercel, e `404`, que a Vercel está sem o `SYNC_SECRET`.

   ```sql
   select created, status_code, content, error_msg from net._http_response order by created desc limit 5;
   ```

5. Em **Canais**, toque em **Reconectar conta**: a permissão nova só vale para quem conecta depois dela. Então ligue a **Baixa automática** e acompanhe a primeira venda.

Ao ligar, o vendedor escolhe se desconta desde a importação, desde o ponto em que a baixa já tinha parado, ou só a partir de agora. Se escolher o passado e já tiver dado baixa à mão, a venda é descontada de novo: confira o estoque dessas peças depois.

Para parar, desligue a opção em **Canais** ou execute `select cron.unschedule('sincronizar');`, que para só a conferência. O Preview com `ML_MOCK=1` oferece **Sincronizar agora** e, com a baixa liberada, **Simular venda no Mercado Livre**.

<p align="right">(<a href="#readme-top">voltar ao topo</a>)</p>

#### Piloto da pausa automática

1. Aplique a migration `0020` no staging e publique um Preview com a chave de sincronização do staging, `ML_MOCK=1` e `SYNC_PAUSA=1`.
2. Conecte a loja simulada, importe os anúncios e ligue **Pausa automática**. Na **Jaqueta simulada**, salve quantidade 1 e um link do Enjoei. Registre a venda no Enjoei e confira **Pausa pendente** na ficha. Em **Canais**, clique em **Sincronizar agora** e volte à ficha para conferir **Pausado** e **Pausado pelo Pilar**.
3. Para o piloto real, use um ambiente com `ML_MOCK` desligado e habilite **Publicação e sincronização** com leitura e escrita no DevCenter e reconecte a loja de teste autorizada em **Canais**. Ligue **Pausa automática**, repita a venda e confira no Mercado Livre que o anúncio foi pausado com o mesmo preço e a mesma quantidade. [Permissões funcionais](https://developers.mercadolivre.com.br/pt_br/permissoes-funcionais) · [Sincronização de publicações](https://developers.mercadolivre.com.br/pt_br/produto-sincronizacao-de-publicacoes)
4. Acompanhe o tempo de confirmação, a idade da pendência mais antiga e as falhas por código. A meta inicial é confirmar 95% das pausas elegíveis em até 10 minutos. Para suspender a automação, desative `SYNC_PAUSA` e publique de novo. A baixa de estoque e **Já pausei** seguem disponíveis.

No SQL Editor, esta consulta resume os pedidos de pausa do piloto feitos desde o corte da conta. Use o mesmo período em que o cron e `SYNC_PAUSA` estiveram ativos para acompanhar a meta.

```sql
with fila as (
  select e.*, e.resultado_pausa in ('pausado_pelo_pilar', 'ja_fora_do_ar', 'pausado_apos_reposicao') as confirmado
    from eventos_sync e
    join sincronizacao_conta s on s.user_id = e.user_id and s.conta_id = e.conta_pausa_id
    join contas_canal c on c.user_id = e.user_id and c.id = s.conta_id and c.id_externo = e.loja_pausa_id
   where e.acao = 'pausar' and e.versao_estoque is not null
     and e.criado_em >= greatest(s.pausa_desde, now() - interval '7 days')
     and e.resultado_pausa is distinct from 'obsoleta'
)
select count(*) as pedidos,
       count(*) filter (where confirmado) as confirmacoes,
       avg(concluido_em - criado_em) filter (where confirmado) as tempo_medio,
       max(now() - criado_em) filter (where concluido_em is null) as pendencia_mais_antiga,
       count(*) filter (where confirmado and criado_em <= now() - interval '10 minutes'
                        and concluido_em - criado_em <= interval '10 minutes')
         as confirmacoes_em_10_min,
       count(*) filter (where criado_em <= now() - interval '10 minutes') as pedidos_com_10_min
  from fila;

select erro, status, count(*) from eventos_sync
 where acao = 'pausar' and erro is not null and criado_em >= now() - interval '7 days'
 group by erro, status order by count(*) desc;
```

## Uso

Com o app aberto, este roteiro passa pelo fluxo principal:

1. Entre com o seu e-mail, pelo link ou pelo código.
2. Toque em **Nova peça** e cadastre uma peça com uma unidade e um link do Enjoei, como `https://www.enjoei.com.br/p/exemplo`.
3. Abra a peça, toque em **Vendi no Enjoei**, informe o preço e confirme a venda.
4. Volte ao **Painel**. A peça saiu da contagem de estoque.

Para incluir o Mercado Livre sem usar uma conta real, preencha `ML_MOCK=1` e `ML_TOKEN_KEY` no `.env.local` e reinicie o app. Em **Canais**, toque em **Conectar Mercado Livre** e depois em **Importar anúncios**. Entram duas peças de exemplo, sem nenhuma chamada ao Mercado Livre. Com `SUPABASE_SYNC_KEY` e `SYNC_VENDAS=1`, toque em **Simular venda anterior**, ligue a **Baixa automática** escolhendo o corte e toque em **Sincronizar agora**. Desde a importação, a sincronização diz que a venda anterior foi descontada e a jaqueta perde uma unidade. Só a partir de agora, diz que ela foi ignorada e o estoque não muda. Se a mesma venda já tinha sido descontada, a sincronização seguinte diz isso. Com a baixa já ligada, **Simular venda no Mercado Livre** desconta na hora.

<p align="right">(<a href="#readme-top">voltar ao topo</a>)</p>

## Arquitetura

Só o servidor do Next.js fala com o Supabase. As telas leem os dados no servidor, as alterações do vendedor passam por Server Actions e o que precisa ser atômico fica em funções SQL. A [sincronização](#sincronização-automática) roda sem vendedor logado, em duas rotas: a do agendamento e a dos avisos do Mercado Livre.

### Modelo de dados

| Tabela ou view | O que guarda |
| --- | --- |
| `produtos` | A peça, com quantidade e custo |
| `anuncios` | O anúncio da peça em um canal, com link, preço e status |
| `contas_canal` | A conta conectada, com os tokens criptografados |
| `sincronizacao_conta` | O que o vendedor ligou na sincronização e até onde as vendas foram conferidas |
| `pedidos` | As vendas, com quanto cada uma descontou do estoque |
| `eventos_sync` | As baixas, as pausas e os avisos, pendentes e confirmados |
| `valor_estoque` | O total do estoque a preço de venda, sem as peças pausadas |

### Organização do código

| Pasta | Conteúdo |
| --- | --- |
| [`src/app/`](src/app/) | Rotas, login, painel e Server Actions |
| [`src/components/`](src/components/) | Formulários, listas, diálogos e avisos |
| [`src/lib/`](src/lib/) | Regras do catálogo, clientes do Supabase e conversão entre reais e centavos |
| [`src/lib/mercado-livre/`](src/lib/mercado-livre/) | Conexão da conta, criptografia dos tokens, importação dos anúncios e leitura dos pedidos |
| [`src/lib/sincronizacao/`](src/lib/sincronizacao/) | Rotina do servidor que sincroniza as contas sem o vendedor logado |
| [`src/testes/`](src/testes/) | Testes que rodam as migrations em um Postgres em memória |
| [`supabase/migrations/`](supabase/migrations/) | Tabelas, políticas de acesso e funções do banco |

### Proteção dos dados

- Toda tabela tem Row Level Security. O vendedor só lê e altera as próprias linhas.
- Os tokens do Mercado Livre são gravados com AES-256-GCM.
- A sessão fica em um cookie `httpOnly`, que os scripts da página não conseguem ler.
- Vendas e eventos são histórico: o vendedor cria e consulta, mas não apaga.
- Das vendas do Mercado Livre, o Pilar guarda o número do pedido, o anúncio, a quantidade, o valor e a data. Nenhum dado do comprador.
- A rotina do servidor usa uma chave própria. Nas tabelas do catálogo e das vendas, ela lê e altera, mas não apaga.

<p align="right">(<a href="#readme-top">voltar ao topo</a>)</p>

## Próximos passos

- [ ] Sincronizar quantidade e reativar anúncios
- [ ] Conectar a Amazon
- [ ] Enviar alertas por e-mail

Nota fiscal, etiquetas e frete, Shopee, criação e edição de anúncios, precificação e app nativo ficam fora do MVP.

## Como contribuir

O projeto não é open source, e a [licença](#licença) não permite reutilizar o código. Se encontrar um problema, abra uma [issue](https://github.com/theomeme/pilar-app/issues/new).

Para quem trabalha no projeto:

1. Crie um branch a partir da `main`, que não recebe push direto.
2. Siga as convenções do [CLAUDE.md](CLAUDE.md) e as [regras de arquitetura](ARCHITECTURE_RULES.md).
3. Rode `npm run lint`, `npm run typecheck` e `npm test`. Se mexeu em rotas ou configuração, rode também `npm run build`.
4. Abra o PR em português, descrevendo o que muda para o vendedor.

Cada PR passa pelo [CI](.github/workflows/ci.yml), que repete essas verificações, e pelo [PR Guard](.github/workflows/pr-guard.yml), que revisa as regras de arquitetura.

### Como aplicar uma migration

O merge na `main` publica o app, e os Previews usam o banco do staging. Se a migration ficar para depois, o app novo chama algo que o banco ainda não tem. Por isso ela entra nos dois bancos **antes do merge**:

1. Crie o arquivo com o próximo número em `supabase/migrations/` e a linha dele em [`supabase/conferir.sql`](supabase/conferir.sql). Os testes falham sem essa linha. A versão do app que está no ar precisa continuar funcionando com o banco já alterado.
2. Aplique no staging. O `--dry-run` mostra o que vai entrar, sem mudar nada.

   ```sh
   npx supabase link --project-ref <projeto do staging>
   npx supabase db push --dry-run --remote
   npx supabase db push --remote
   ```

3. Execute o `conferir.sql` no **SQL Editor** do staging. Todas as linhas precisam dizer `sim`.
4. Teste a mudança no Preview do PR.
5. Repita os passos 2 e 3 com o projeto de produção e faça o merge.

O `db push` pula o que já está no histórico do banco. Se uma migration foi colada à mão no SQL Editor, registre o número dela antes, sem rodar o arquivo de novo:

```sh
npx supabase migration repair 0012 --status applied --remote
```

Pelo conector MCP do Supabase, rode o arquivo com `execute_sql` e registre o número com esse mesmo comando. Não use o `apply_migration`: ele registra data e hora no lugar do número, e o `db push` seguinte para com erro.

## Licença

© 2026 Theodoro Mimura. Software proprietário, com todos os direitos reservados. O código está público apenas para consulta: usar, copiar, modificar ou distribuir exige autorização por escrito. Veja os [termos completos](LICENSE).

## Contato

Theodoro Mimura · [@theomeme](https://github.com/theomeme)

Repositórios: [aplicativo](https://github.com/theomeme/pilar-app) e [landing page](https://github.com/theomeme/pilar-landpage)

## Agradecimentos

- [Best-README-Template](https://github.com/othneildrew/Best-README-Template), base da estrutura deste README
- [Lucide](https://lucide.dev), ícones do app
- [Open Sans](https://github.com/googlefonts/opensans), fonte do app, sob a [SIL Open Font License](src/assets/fonts/open-sans-LICENSE.txt)
- [Shields.io](https://shields.io), selos desta página

<p align="right">(<a href="#readme-top">voltar ao topo</a>)</p>

<!-- Links e selos -->
[ci-selo]: https://github.com/theomeme/pilar-app/actions/workflows/ci.yml/badge.svg?branch=main
[ci-url]: https://github.com/theomeme/pilar-app/actions/workflows/ci.yml
[licenca-selo]: https://img.shields.io/badge/licen%C3%A7a-propriet%C3%A1ria-1b3962
[licenca-url]: LICENSE
[status-selo]: https://img.shields.io/badge/status-MVP_em_desenvolvimento-865711
[status-url]: #próximos-passos
[next-selo]: https://img.shields.io/badge/Next.js_15-000000?style=for-the-badge&logo=nextdotjs&logoColor=white
[next-url]: https://nextjs.org
[react-selo]: https://img.shields.io/badge/React_19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB
[react-url]: https://react.dev
[typescript-selo]: https://img.shields.io/badge/TypeScript_5-3178C6?style=for-the-badge&logo=typescript&logoColor=white
[typescript-url]: https://www.typescriptlang.org
[tailwind-selo]: https://img.shields.io/badge/Tailwind_CSS_4-0F172A?style=for-the-badge&logo=tailwindcss&logoColor=38BDF8
[tailwind-url]: https://tailwindcss.com
[supabase-selo]: https://img.shields.io/badge/Supabase-1F1F1F?style=for-the-badge&logo=supabase&logoColor=3FCF8E
[supabase-url]: https://supabase.com
[vercel-selo]: https://img.shields.io/badge/Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white
[vercel-url]: https://vercel.com
