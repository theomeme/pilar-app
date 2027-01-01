# Baixa automática do Mercado Livre

Com `SYNC_VENDAS=1`, Canais mostra a **Baixa automática**. Ao ligar, se já houver anúncio importado, abre a janela **Quais vendas descontar do estoque?**. A primeira opção é **Desde a importação, em …** ou, se a baixa já tiver um ponto de partida, **Desde …** com a data da última conferência ou, se ela ainda não aconteceu, a do corte. A segunda opção é **Só a partir de agora**. Nenhuma vem marcada. Sem anúncio importado, a baixa liga direto.

## Sub-features

- `baixa-janela` abre a escolha ao clicar em Ligar e não liga enquanto nada estiver marcado.
- `baixa-cancelar` fecha a janela e mantém a baixa desligada.
- `baixa-importacao` desconta a venda anterior simulada.
- `baixa-agora` ignora a venda anterior ao corte.
- `baixa-religar` mostra **Desde** com a data do ponto de partida, não a da importação.
- `baixa-textos` mostra os avisos de acesso, venda cancelada e desconectar.

## How to get to it (user POV)

- Menu `Canais`, cartão do Mercado Livre, botão `Ligar` da Baixa automática.
- No modo simulado: `Simular venda anterior`, depois `Sincronizar agora`.

## Driving it with Playwright

Pré-condições:

- App com `ML_MOCK=1`, `SYNC_VENDAS=1` e `ML_TOKEN_KEY`.
- Logado, Mercado Livre conectado e anúncios importados.

- **Janela.** Clique em `Ligar`. Aparece o título `Quais vendas descontar do estoque?`. `Ligar baixa automática` está desabilitado. `Cancelar` fecha e a opção continua Desligada.
- **Desde a importação.** `Simular venda anterior`, ligue escolhendo a primeira opção, `Sincronizar agora`. Aparece `A venda anterior foi encontrada e descontada.` A Jaqueta simulada perde uma unidade.
- **Só a partir de agora.** Noutra conta, simule a venda anterior, ligue com a segunda opção e sincronize. Aparece `A venda anterior foi encontrada e ignorada.` O estoque não muda. Se a mensagem não citar a venda, o teste não vale.
- **Religar.** Desligue e clique em `Ligar` de novo. A primeira opção começa com `Desde` e a data da conferência ou do corte.
- **Reconectar.** Ligue com `Só a partir de agora`, desconecte e conecte de novo a mesma loja, sem importar. Clique em `Ligar`. A primeira opção começa com `Desde`, não com `Desde a importação`.
- **Já descontada.** Depois de descontar a venda anterior, toque em `Sincronizar agora` de novo. Aparece `A venda anterior já tinha sido descontada.`

## Gotchas

- A venda anterior simulada fica num cookie httpOnly deste vendedor. Outro vendedor no mesmo navegador não a vê.
- Sem `SYNC_VENDAS=1` a opção não aparece.
