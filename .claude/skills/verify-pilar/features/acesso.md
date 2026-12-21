# Acesso

O vendedor informa o e-mail, recebe um link de acesso e, ao abri-lo no mesmo aparelho, cai no Painel. Sem sessão, qualquer rota do app leva para o login. O botão Sair encerra a sessão.

## Sub-features

- `acesso-link` pede o link na tela de login e mostra a confirmação de envio.
- `acesso-callback` abre o link do e-mail e chega em `/painel` com sessão.
- `acesso-protecao` redireciona `/painel`, `/pecas` e `/pecas/nova` para `/login` sem sessão.
- `acesso-erro` mostra "Não foi possível enviar o link. Tente de novo." quando o callback falha.
- `acesso-sair` encerra a sessão pelo botão Sair.

## How to get to it (user POV)

- Abrir `http://localhost:3100/` ou `/login`.
- Abrir o link "Entrar" recebido por e-mail.
- Clicar em `Sair` no menu superior de qualquer tela logada.

## Driving it with Playwright

Pré-condições:

- `doctor.sh` todo `ok`; contexto de navegador novo (sem cookies).

- **Pedir o link.** `pagina.goto(APP_URL + "/login")`, `getByLabel("E-mail").fill(email)`, clicar em `getByRole("button", { name: "Receber link de acesso" })`. Aparece "Enviamos um link de acesso para o seu e-mail." e a URL termina em `/login?enviado=1`.
- **Abrir o link.** `entrar(pagina, env, email)` faz os dois passos e abre o link do Mailpit. A URL final é `/painel` e o menu mostra `Sair`.
- **Proteção.** Num contexto novo, `pagina.goto(APP_URL + "/pecas")`. A URL final é `/login`.
- **Link inválido.** `pagina.goto(APP_URL + "/auth/callback?code=invalido")`. A tela de login mostra "Não foi possível enviar o link. Tente de novo."
- **Sair.** Logado, clique em `getByRole("button", { name: "Sair" })`. A URL vira `/login`, e `pagina.goto(APP_URL + "/painel")` volta para `/login`.
- **Prova.** Screenshot e ARIA de `/login?enviado=1`, de `/painel` logado e de `/login` após Sair.

## Gotchas

- O fluxo é PKCE: o link só funciona no mesmo contexto que pediu (o cookie `code_verifier` fica lá). Abrir o link em outro contexto cai em `/login?erro=envio`, e isso não é bug.
- O link é de uso único. Abrir duas vezes falha na segunda.
- O mesmo texto de erro aparece para falha no envio e para falha no callback; olhe a URL de origem para saber qual foi.
- O e-mail só sai do Supabase local para o Mailpit (`MAILPIT_URL`). Nenhum e-mail real é enviado.
