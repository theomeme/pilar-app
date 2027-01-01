# Catálogo de peças

O vendedor cadastra cada peça uma vez, com título, SKU opcional, quantidade, custo unitário e, se quiser, o link e o preço do anúncio no Enjoei. A peça e o anúncio são salvos juntos: se um falha, nenhum é gravado e o formulário mantém o que foi digitado. Depois pode editar ou excluir na ficha da peça. A lista mostra o custo, o canal Enjoei e o selo "N em estoque" ou "Vendida".

## Sub-features

- `pecas-vazio` mostra "Nenhuma peça cadastrada ainda." para um vendedor novo.
- `pecas-criar` salva uma peça e volta para a lista.
- `pecas-validar` recusa título vazio, custo inválido e link fora de enjoei.com.br com mensagem na tela.
- `pecas-editar` salva alterações na ficha e mostra "Alterações salvas.".
- `pecas-zerar` grava `eventos_sync` com a pausa de cada anúncio quando a ficha leva a quantidade a 0.
- `pecas-enjoei` cria, troca ou remove o vínculo com o anúncio do Enjoei pelo campo de link.
- `pecas-preco-enjoei` guarda o preço do anúncio do Enjoei, que passa a contar no valor do estoque e aparece como preço de venda na lista.
- `pecas-excluir` apaga a peça pela ficha.
- `pecas-isolamento` mostra a cada vendedor só as próprias peças (RLS).

## How to get to it (user POV)

- Menu `Peças`, depois o botão `Nova peça`.
- Na lista, clicar na peça para abrir a ficha (`/pecas/<id>`).
- Link "Cadastre suas peças" no cartão do Painel.

## Driving it with Playwright

Pré-condições:

- Logado com um vendedor novo (`entrar`).

- **Lista vazia.** Clique em `getByRole("link", { name: "Peças", exact: true })`. Aparece "Nenhuma peça cadastrada ainda."
- **Criar.** Clique em `Nova peça`, preencha `getByLabel("Título")`, `"Quantidade"` = `1`, `"Custo (R$)"` = `35,90` e `"Link do anúncio no Enjoei"` = `https://www.enjoei.com.br/p/teste`, e clique em `Salvar peça`. A URL vira `/pecas` e o link da peça mostra "custo R$ 35,90 · Enjoei" e "1 em estoque".
- **Validar.** Em `Nova peça`, envie custo `abc`: aparece "Custo inválido. Use por exemplo 35,90.". Envie link `https://exemplo.com/x`: aparece "O link precisa ser de enjoei.com.br.". Envie um link do Enjoei com `getByLabel("Preço no Enjoei (opcional)")` = `abc`: aparece "Preço inválido. Use por exemplo 89,90." e os outros campos continuam preenchidos. Título vazio é barrado pelo `required` do navegador, sem ir ao servidor.
- **Editar.** Abra a peça, mude `"Quantidade"` para `2` e clique em `Salvar alterações`. Aparece "Alterações salvas."; depois de recarregar, o campo mostra `2` e a lista mostra "2 em estoque".
- **Remover o Enjoei.** Na ficha, esvazie o link e salve. A seção "Vendeu no Enjoei?" some depois de recarregar, e a lista perde o "· Enjoei".
- **Excluir.** Na ficha, clique em `getByRole("button", { name: "Excluir peça" })`. Abre um diálogo com o nome da peça, o aviso de que a exclusão não tem volta, `Cancelar` (foco inicial) e `Excluir`. Cancelar fecha o diálogo e a peça continua. Confirmar leva a `/pecas` e a peça some.
- **Isolamento.** Num segundo contexto, com outro `emailDeTeste()`, abra `/pecas/<id da peça do primeiro>`. Deve dar 404 (`notFound`).
- **Prova.** Screenshots antes e depois de cada mutação, mais `consultar(env, "produtos?titulo=eq.<título>&select=*,anuncios(*)")` para conferir quantidade, `custo_centavos` e o anúncio.

## Gotchas

- `Excluir peça` abre confirmação; só o botão `Excluir` do diálogo chama a exclusão. Escape e `Cancelar` fecham sem apagar.
- Quantidade negativa é barrada pelo `min=0` do navegador; para testar a mensagem do servidor seria preciso burlar a tela, o que não é caminho de usuário.
- O custo aceita `35,90`, `35.90` e `1.234,56`; o banco guarda centavos inteiros (`custo_centavos`).
- O rótulo do campo do Enjoei inclui o texto de ajuda; use `getByLabel("Link do anúncio no Enjoei")` (busca por trecho), não o rótulo completo.
