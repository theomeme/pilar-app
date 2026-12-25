# Juntar peças

Quem cadastra a peça à mão e depois importa o mesmo item do Mercado Livre fica com duas peças. Na ficha da importada, o vendedor escolhe a peça que já tinha, confere as duas lado a lado e confirma. Sobra a peça escolhida, com o estoque, o custo e o SKU dela e os anúncios das duas.

## Sub-features

- `juntar-sugestoes` lista até 5 peças de título parecido, sem a própria peça.
- `juntar-busca` procura por título ou SKU.
- `juntar-comparar` mostra "Fica", "Sai do catálogo" e "Como a peça vai ficar". "Ficar com os dados da outra" inverte as duas.
- `juntar-vendida` pergunta "Unidades que você ainda tem" quando a peça que sai teve venda ou está sem estoque e a que fica tem unidades.
- `juntar-dois-enjoei` exige "Já tirei esse anúncio do Enjoei" quando cada peça tem um link diferente.
- `juntar-reimportar` mantém a junção quando os anúncios são importados de novo.

## How to get to it (user POV)

- Menu `Peças`, abrir uma peça com anúncio do Mercado Livre, seção "Peça repetida?", link `É a mesma peça que…`.

## Driving it with Playwright

Pré-condições:

- App com `ML_MOCK=1`, Mercado Livre conectado em `/canais` e anúncios importados. O modo simulado traz "Jaqueta simulada" (10 unidades) e "Bolsa pausada simulada".
- Uma peça criada pela tela com título "Jaqueta azul simulada", quantidade 1, SKU e link do Enjoei.

Passos:

- **Juntar.** Na ficha de "Jaqueta simulada", clique em `getByRole("link", { name: "É a mesma peça que…" })`, escolha a jaqueta cadastrada e clique em `getByRole("button", { name: "Juntar peças" })`. Aparece "Peças juntadas. Agora é uma peça só, com um estoque.".
- **Vender.** Registre a venda no Enjoei. `eventos_sync` deve ter `pausar` com status `pendente` para o anúncio `MLB1001`.
- **Reimportar.** Importe de novo em `/canais`. O número de peças não muda e a quantidade continua 0.
- **Venda no meio.** Abra a comparação numa aba, venda a peça que sai em outra e confirme na primeira. A tela pede as unidades restantes em vez de juntar.

## Gotchas

- `/pecas/<id>/juntar` responde 404 quando qualquer uma das duas peças é de outro vendedor.
- A junção só pode baixar o estoque da peça que fica, nunca aumentar.
