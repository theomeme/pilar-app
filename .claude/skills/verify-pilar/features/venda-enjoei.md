# Venda no Enjoei

Como o Enjoei não tem API, o vendedor registra a venda à mão na ficha da peça. Isso baixa uma unidade, grava o pedido e, se o estoque zerar, marca o anúncio do Enjoei como pausado e cria eventos de sincronização para os outros anúncios ativos. É a promessa central do Pilar: a mesma peça não pode ser vendida duas vezes.

## Sub-features

- `venda-registrar` registra a venda e mostra "Venda registrada. Restam N." ou, ao zerar, "Venda registrada. A peça zerou e os anúncios nos outros canais vão ser pausados.".
- `venda-zerar` com estoque 0: botão `Vendi no Enjoei` desabilitado, selo "Vendida" na lista, anúncio `pausado` no banco.
- `venda-preco` recusa preço inválido com "Preço inválido. Use por exemplo 89,90.".
- `venda-sem-estoque` responde "Esta peça já está sem estoque." se a venda chegar com quantidade 0.
- `venda-eventos` grava `eventos_sync` para os outros anúncios ativos da peça (Mercado Livre e Amazon ainda não têm tela para criar esses anúncios).

## How to get to it (user POV)

- Menu `Peças`, abrir uma peça que tenha link do Enjoei, seção "Vendeu no Enjoei?".

## Driving it with Playwright

Pré-condições:

- Logado com um vendedor novo e uma peça criada pela tela com quantidade 1, custo `35,90` e link do Enjoei (veja catalogo-pecas.md).

Jornada pronta: `node .claude/skills/verify-pilar/scripts/jornada-venda-enjoei.cjs` cobre `venda-registrar` e `venda-zerar`, com evidências e conferência no banco.

- **Registrar.** Na ficha, `getByLabel("Preço de venda (R$)").fill("89,90")` e clique em `getByRole("button", { name: "Vendi no Enjoei" })`. Aparece "Venda registrada. A peça zerou...".
- **Estado zerado.** Recarregue: o botão `Vendi no Enjoei` fica desabilitado. Na lista, a peça mostra "Vendida". No painel, o valor cai R$ 35,90.
- **Restam N.** Com quantidade 2, a primeira venda mostra "Venda registrada. Restam 1." e o anúncio continua `ativo`.
- **Preço inválido.** Preço `abc` mostra "Preço inválido. Use por exemplo 89,90." e nada muda no banco.
- **Prova no banco.** `consultar(env, "produtos?titulo=eq.<título>&select=id,quantidade,anuncios(id,canal,status)")` deve mostrar `quantidade: 0` e `status: "pausado"`. `consultar(env, "pedidos?anuncio_id=eq.<id>")` deve mostrar exatamente um pedido com `bruto_centavos: 8990`.

## Gotchas

- **Formulário desatualizado depois da venda.** Logo após "Vendi no Enjoei", sem recarregar, o campo `Quantidade` da ficha continua mostrando o valor antigo (por exemplo, 1) e o botão de venda ainda parece habilitado. Se o vendedor clicar em `Salvar alterações` nesse estado, o estoque antigo volta a ser gravado (reproduzido em 2026-12-15: `quantidade` voltou a 1 com o anúncio do Enjoei ainda `pausado`). A jornada recarrega antes de conferir; não trate essa tela intermediária como prova de estoque.
- `venda-sem-estoque` não é alcançável pela tela com estoque 0, porque o botão fica desabilitado. Só aparece com duas abas abertas na mesma peça; teste assim ou declare como não alcançado.
- `venda-eventos`: ainda não há caminho de usuário para criar anúncios de Mercado Livre ou Amazon, então não dá para provar pela interface que outros canais receberam evento. Declare como não alcançado em vez de inserir anúncios direto no banco.
- O preço vazio vira R$ 0,00 (`paraCentavos("")` retorna 0) e a venda é aceita.
