#!/usr/bin/env node
// Jornada principal do Pilar, do jeito que o vendedor faz:
// entra pelo link do e-mail, cadastra uma peça única com link do Enjoei, vê o painel,
// registra a venda no Enjoei e confere que a peça zerou, o anúncio pausou e o painel baixou.
// Uso: node .claude/skills/verify-pilar/scripts/jornada-venda-enjoei.cjs
const fs = require("node:fs");
const path = require("node:path");
const v = require("./lib.cjs");

const BRL = (valor) => new RegExp(`R\\$\\s${valor.replace(".", "\\.")}`);

(async () => {
  const env = v.lerEstado();
  const pasta = v.pastaEvidencias("venda-enjoei");
  const { navegador, pagina } = await v.abrirNavegador();
  const reg = v.criarRegistro(pasta, pagina);
  const email = v.emailDeTeste();
  const titulo = `Jaqueta jeans anos 90 (${Date.now()})`;
  const resumo = { feature: "venda-enjoei", email, titulo, app: env.APP_URL, passos: reg.passos };

  try {
    await v.entrar(pagina, env, email);
    const painel = pagina.getByRole("main");
    v.afirmar(await painel.getByText(BRL("0,00")).isVisible(), "painel novo mostra R$ 0,00");
    v.afirmar(await painel.getByText("Em estoque").isVisible(), "painel novo mostra Em estoque");
    await reg.passo("painel-vazio", "login pelo link do e-mail levou ao /painel com R$ 0,00");

    await pagina.getByRole("link", { name: "Peças", exact: true }).first().click();
    await pagina.getByRole("link", { name: "Nova peça" }).click();
    await pagina.getByLabel("Título").fill(titulo);
    await pagina.getByLabel("Quantidade").fill("1");
    await pagina.getByLabel("Custo unitário").fill("35,90");
    await pagina.getByLabel("Link do anúncio no Enjoei").fill("https://www.enjoei.com.br/p/jaqueta-jeans-verifica");
    await reg.passo("nova-peca-preenchida", "formulário de nova peça preenchido");
    await pagina.getByRole("button", { name: "Cadastrar peça" }).click();
    await pagina.waitForURL("**/pecas");
    const item = pagina.getByRole("link", { name: new RegExp(titulo.replace(/[()]/g, "\\$&")) });
    await item.waitFor();
    const linha = pagina.getByRole("row", { name: new RegExp(titulo.replace(/[()]/g, "\\$&")) });
    v.afirmar(await linha.getByText("Em estoque").isVisible(), "lista mostra Em estoque");
    v.afirmar(await linha.getByText("Enjoei").isVisible(), "lista marca o canal Enjoei");
    await reg.passo("lista-com-peca", "peça aparece na lista com Em estoque e Enjoei");

    await pagina.getByRole("link", { name: "Painel", exact: true }).locator("visible=true").click();
    await pagina.getByRole("heading", { name: "Painel" }).waitFor();
    await pagina.getByRole("main").getByText("Em estoque").first().waitFor();
    v.afirmar(await pagina.getByRole("main").getByText("1").first().isVisible(), "painel mostra 1 em estoque");
    await reg.passo("painel-com-peca", "painel mostra 1 em estoque");

    await pagina.getByRole("link", { name: "Peças", exact: true }).first().click();
    await item.click();
    await pagina.getByRole("heading", { name: "Venda no Enjoei" }).waitFor();
    await pagina.getByRole("button", { name: "Vendi no Enjoei" }).click();
    await pagina.getByLabel("Preço de venda (R$)").fill("89,90");
    await pagina.getByRole("button", { name: "Confirmar venda" }).click();
    await pagina.getByText("Venda registrada. A peça zerou").waitFor();
    await reg.passo("venda-registrada", "mensagem 'Venda registrada. A peça zerou...' após confirmar a venda");

    await pagina.reload();
    v.afirmar(await pagina.getByRole("button", { name: "Sem estoque" }).isDisabled(), "botão de venda fica desabilitado sem estoque");
    await reg.passo("ficha-sem-estoque", "após recarregar, o botão Sem estoque está desabilitado");

    await pagina.getByRole("link", { name: "Peças", exact: true }).first().click();
    await item.waitFor();
    const linhaVendida = pagina.getByRole("row", { name: new RegExp(titulo.replace(/[()]/g, "\\$&")) });
    v.afirmar(await linhaVendida.getByText("Sem estoque").isVisible(), "lista marca a peça como Sem estoque");
    await reg.passo("lista-vendida", "a peça aparece como Sem estoque na lista");

    await pagina.getByRole("link", { name: "Painel", exact: true }).locator("visible=true").click();
    await pagina.getByRole("heading", { name: "Painel" }).waitFor();
    await pagina.getByRole("main").getByText("Em estoque").first().waitFor();
    v.afirmar(await pagina.getByRole("main").getByText(BRL("0,00")).first().isVisible(), "painel volta a R$ 0,00");
    await reg.passo("painel-apos-venda", "painel voltou a R$ 0,00 e 0 peças");

    // Efeitos no banco, lidos por fora do app.
    const [produto] = await v.consultar(env, `produtos?titulo=eq.${encodeURIComponent(titulo)}&select=id,quantidade,custo_centavos,anuncios(id,canal,status,url)`);
    v.afirmar(produto, "produto existe no banco");
    v.afirmar(produto.quantidade === 0 && produto.custo_centavos === 3590, "produto com quantidade 0 e custo 3590");
    const anuncio = produto.anuncios.find((a) => a.canal === "enjoei");
    v.afirmar(anuncio?.status === "pausado", "anúncio do Enjoei ficou pausado");
    const pedidos = await v.consultar(env, `pedidos?anuncio_id=eq.${anuncio.id}&select=canal,quantidade,bruto_centavos,liquido_centavos`);
    v.afirmar(pedidos.length === 1 && pedidos[0].bruto_centavos === 8990, "exatamente 1 pedido de R$ 89,90 gravado");
    resumo.banco = { produto, pedidos };
    resumo.resultado = "passou";
    console.log("✓ banco: produto zerado, anúncio pausado, 1 pedido de 8990 centavos");
  } catch (erro) {
    resumo.resultado = "falhou";
    resumo.erro = String(erro?.stack ?? erro);
    await pagina.screenshot({ path: path.join(pasta, "falha.png"), fullPage: true }).catch(() => {});
    console.error(erro);
    process.exitCode = 1;
  } finally {
    fs.writeFileSync(path.join(pasta, "resumo.json"), JSON.stringify(resumo, null, 2));
    await navegador.close();
    console.log(`Evidências: ${pasta}`);
  }
})();
