# Mapa de verificação do Pilar

Este diretório é a fonte mantida para verificar o que o vendedor vê e faz no Pilar. Leia este índice antes de dirigir o app e use o arquivo da feature como receita.

## Pré-condições de base

- Instância subida por `scripts/iniciar.sh` em `http://localhost:3100`, com `scripts/doctor.sh` todo `ok`.
- Um vendedor novo por execução: `emailDeTeste()` e login por `entrar()` (link do e-mail lido no Mailpit).
- Nunca dirija uma instância que esta execução não iniciou, nem o `npm run dev` do vendedor.

## Convenções

- Comece cada receita logado com um vendedor novo, sem peças, a menos que as pré-condições digam outra coisa.
- Use nomes acessíveis (`getByRole`, `getByLabel`) com os textos em pt-BR da tela, nunca posição ou classes do Tailwind.
- Títulos de peça levam um carimbo (`Date.now()`) para serem únicos e consultáveis no banco.
- Consultas ao banco (`consultar`) só conferem efeitos; quem age é sempre a interface.

## Prova e pulos

- Capture a ação e o estado resultante (antes e depois), com screenshot e snapshot ARIA.
- Toda mutação é conferida em uma segunda visão: outra tela, a página recarregada ou o banco.
- Registre a feature e a entrada usada em `resumo.json`.
- Se uma entrada não puder ser alcançada, informe o comando tentado e a pré-condição que faltou. Não declare como verificada uma entrada que você pulou.

## Contrato de cada arquivo

Título H1 e um parágrafo com o comportamento visível. Depois, exatamente quatro H2, nesta ordem: `Sub-features`, `How to get to it (user POV)`, `Driving it with Playwright` e `Gotchas`.

## Features

- [Acesso](./acesso.md): login pelo link do e-mail, proteção das rotas e saída.
- [Catálogo de peças](./catalogo-pecas.md): criar, editar e excluir peças, com validações e o link do Enjoei.
- [Venda no Enjoei](./venda-enjoei.md): registrar a venda manual, baixar o estoque e pausar o anúncio (tem jornada pronta).
- [Painel de estoque](./painel-estoque.md): quantidade de peças e valor do estoque a preço de venda.
- [Juntar peças](./juntar-pecas.md): ligar o anúncio importado do Mercado Livre à peça já cadastrada, com um estoque só.
- [Baixa automática do Mercado Livre](./baixa-mercado-livre.md): escolher quais vendas descontar ao ligar a baixa, no modo simulado.
