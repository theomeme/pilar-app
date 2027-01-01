# Painel de estoque

O Painel é a tela inicial depois do login. Mostra o valor do estoque a preço de venda (preço × quantidade das peças com anúncio ativo), quantas unidades estão em estoque e quantas dessas peças têm ou não têm preço. Peças com todos os anúncios pausados ficam fora do total e são contadas em "N peças pausadas fora do total".

## Sub-features

- `painel-vazio` mostra "R$ 0,00" e "0 peças em estoque" para um vendedor novo.
- `painel-soma` soma preço × quantidade das peças com anúncio ativo do vendedor.
- `painel-venda` baixa o valor e a contagem depois de uma venda.
- `painel-isolamento` não soma peças de outros vendedores.

## How to get to it (user POV)

- Logo após o login (que termina em `/painel`).
- Menu `Painel` ou o logotipo `Pilar`.
- Abrir `http://localhost:3100/`, que redireciona para `/painel`.

## Driving it with Playwright

Pré-condições:

- Logado com um vendedor novo.

- **Vazio.** Depois de `entrar`, `getByRole("main")` mostra `R$ 0,00` e "0 peças em estoque".
- **Soma.** Crie pela tela uma peça com quantidade 1, link do Enjoei e `"Preço no Enjoei (opcional)"` = `35,90` e outra com quantidade 2, outro link e preço `10,00`. Clique em `Painel`: aparece `R$ 55,90`, "Só peças com anúncio ativo", "3 peças em estoque", 2 em "Com preço" e 0 em "Sem preço". Uma terceira peça, sem link, soma 1 em "Sem preço" e não muda o valor.
- **Depois da venda.** Registre a venda de uma peça (venda-enjoei.md) e volte ao `Painel`: o valor cai o preço da peça e a contagem cai 1. Peça zerada sai de "Com preço" e não entra em "Sem preço".
- **Isolamento.** Com outro vendedor novo no mesmo instante, o painel dele continua com `R$ 0,00`.
- **Prova.** Screenshots do painel antes e depois de cada mudança, mais `consultar(env, "valor_estoque?select=*")` com a chave de serviço para ver a soma por `user_id`.

## Gotchas

- O valor usa `toLocaleString("pt-BR")`, que coloca um espaço não separável entre `R$` e o número; compare com regex `/R\$\s35,90/`, não com a string literal.
- O texto é "1 peça em estoque" no singular e "N peças em estoque" no plural (incluindo 0).
- O painel não mostra o caixa por canal (bruto, taxas, líquido) previsto no MVP: isso ainda não existe na tela.
