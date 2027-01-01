# Acesso

O vendedor informa o e-mail e recebe um link e, com `LOGIN_COM_CODIGO=1`, também um código. Se ele abre o link no mesmo navegador, a aba em que fez o pedido entra no Painel sozinha, e a aba aberta pelo e-mail avisa que pode ser fechada. Se a aba do pedido não existe mais, a aba do e-mail vai para o Painel. O código funciona em qualquer navegador ou aparelho e leva ao Painel a aba em que foi digitado. Sem sessão, qualquer rota do app leva para o login. O botão Sair encerra a sessão. A verificação local sobe com `LOGIN_COM_CODIGO=1`. Sem essa variável, a tela não oferece código, a confirmação pede para abrir o link neste mesmo navegador e o reenvio continua disponível.

## Sub-features

- `acesso-link` pede o link na tela de login e mostra a confirmação de envio. Com o código desligado, o reenvio continua na confirmação.
- `acesso-callback` abre o link do e-mail, passa por `/acesso-confirmado` e chega em `/painel` com sessão.
- `acesso-duas-abas` leva a aba do pedido para `/painel` e mostra "Você entrou no Pilar" na aba do e-mail.
- `acesso-codigo` entra com o código, na confirmação ou em `/login?codigo=1` em outro navegador.
- `acesso-ja-entrou` redireciona `/login` para `/painel` quando já há sessão.
- `acesso-protecao` redireciona `/painel`, `/pecas` e `/pecas/nova` para `/login` sem sessão.
- `acesso-erro` mostra o aviso de outro navegador ou de link expirado quando o callback falha.
- `acesso-sair` encerra a sessão pelo botão Sair.

## How to get to it (user POV)

- Abrir `http://localhost:3100/` ou `/login`.
- Abrir o link "Entrar" recebido por e-mail.
- Clicar em `Sair` no menu superior de qualquer tela logada.

## Driving it with Playwright

Pré-condições:

- `doctor.sh` todo `ok`; contexto de navegador novo (sem cookies).

- **Pedir o link.** `pagina.goto(APP_URL + "/login")`, `getByLabel("E-mail").fill(email)`, clicar em `getByRole("button", { name: "Receber link de acesso" })`. Com `LOGIN_COM_CODIGO=1`, aparece "Enviamos um link de acesso para {e-mail}. Abra o link neste mesmo navegador ou digite o código." Sem a variável, o texto é "Enviamos um link de acesso para {e-mail}. Abra o link neste mesmo navegador.", o campo de código e o link "Já tenho um código" somem, e o botão de reenvio continua na confirmação. A URL termina em `/login?enviado=1`.
- **Abrir o link.** `entrar(pagina, env, email)` faz os dois passos e abre o link do Mailpit na mesma aba. Como a aba do pedido deixa de existir, `/acesso-confirmado` espera 500 ms e a URL final é `/painel`. O menu mostra `Sair`.
- **Duas abas.** Peça o link em `pagina` e abra o link do Mailpit em `const abaDoEmail = await pagina.context().newPage()`. `pagina` vai sozinha para `/painel`. `abaDoEmail` fica em `/acesso-confirmado` com o título "Você entrou no Pilar", o texto "Sua conta já está aberta na aba em que você pediu o link. Pode fechar esta." e o link `Abrir o painel aqui`.
- **Entrar com o código.** Leia os 6 dígitos no e-mail do Mailpit. Num contexto novo, abra `/login`, clique em `Já tenho um código`, preencha `getByLabel("E-mail")` e `getByLabel("Código")` e clique em `Entrar`. A URL final é `/painel`. No contexto que pediu, só o código é necessário. Código errado mostra "Código errado. Confira o código do e-mail mais recente." e continua na tela; em outro contexto, "Código errado ou vencido. Confira o e-mail mais recente ou peça outro."
- **Já entrou.** Logado, `pagina.goto(APP_URL + "/login")`. A URL final é `/painel`.
- **Proteção.** Num contexto novo, `pagina.goto(APP_URL + "/pecas")`. A URL final é `/login`.
- **Link inválido.** `pagina.goto(APP_URL + "/auth/callback?code=invalido")`. A tela de login mostra "Esse link foi aberto em outro navegador ou aparelho e não vale mais. Peça outro abaixo e use o código do novo e-mail, ou abra o link neste mesmo navegador."
- **Sair.** Logado, clique em `getByRole("button", { name: "Sair" })`. A URL vira `/login`, e `pagina.goto(APP_URL + "/painel")` volta para `/login`.
- **Prova.** Screenshot e ARIA de `/login?enviado=1`, de `/acesso-confirmado` com a aba do pedido aberta, de `/painel` logado e de `/login` após Sair.

## Gotchas

- O fluxo é PKCE: o link só funciona no mesmo contexto que pediu (o cookie `code_verifier` fica lá). Abrir o link em outro contexto cai em `/login?erro=navegador`.
- O código e o link são o mesmo acesso: usar um inutiliza o outro, e pedir outro e-mail inutiliza os anteriores.
- O Auth responde `otp_expired` para código errado e vencido. A tela separa os dois pela hora do envio, guardada em cookie.
- O modelo do e-mail está em `supabase/templates/acesso.html`. Se o Supabase local já estava de pé, reinicie-o para carregar o modelo.
- O link é de uso único. Abrir duas vezes falha na segunda e cai em `/login?erro=link`. Com sessão, `/login` leva ao `/painel` e o aviso de link usado não aparece.
- O e-mail da confirmação fica num cookie httpOnly, não na URL. Entrar e sair apagam o cookie.
- O e-mail só sai do Supabase local para o Mailpit (`MAILPIT_URL`). Nenhum e-mail real é enviado.
