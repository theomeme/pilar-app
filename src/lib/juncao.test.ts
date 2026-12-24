import { describe, expect, it } from "vitest";
import { maisParecidas, preverJuncao, semelhanca, type PecaDaJuncao } from "./juncao";

describe("semelhanca de títulos", () => {
  it("ignora acento, maiúscula, ordem e palavras de ligação", () => {
    expect(semelhanca("Relógio de pulso Seiko", "SEIKO relogio pulso")).toBe(1);
  });

  it("reconhece o título cadastrado dentro do título longo do Mercado Livre", () => {
    expect(semelhanca("Jaqueta jeans", "Jaqueta Jeans Vintage Levis Feminina Azul Tamanho M")).toBeGreaterThan(0.5);
  });

  it("não sugere peças que só têm uma palavra em comum", () => {
    expect(semelhanca("Bolsa", "Bolsa de couro marrom grande")).toBeLessThan(0.5);
    expect(semelhanca("Vestido floral", "Câmera analógica")).toBe(0);
  });

  it("põe o título igual antes do parecido", () => {
    const pecas = [{ titulo: "Saia" }, { titulo: "Jaqueta jeans azul" }, { titulo: "Jaqueta jeans" }];
    expect(maisParecidas(pecas, "jaqueta jeans").map(({ titulo }) => titulo)).toEqual(["Jaqueta jeans", "Jaqueta jeans azul", "Saia"]);
  });
});

describe("prévia da junção", () => {
  const anuncio = (canal: string, url: string | null = null, status = "ativo") => ({ id: `${canal}-${url}`, canal, status, url, id_externo: null });
  const peca = (dados: Partial<PecaDaJuncao>): PecaDaJuncao => ({
    id: "p", titulo: "Jaqueta", sku: null, quantidade: 1, custo_centavos: 0, anuncios: [], ...dados,
  });

  it("mantém um link do Enjoei só e avisa qual sai", () => {
    const sai = peca({ anuncios: [anuncio("mercado_livre"), anuncio("enjoei", "b")] });
    const previsto = preverJuncao(sai, peca({ anuncios: [anuncio("enjoei", "a")] }), false);

    expect(previsto.anuncios.map(({ canal, url }) => [canal, url])).toEqual([["enjoei", "a"], ["mercado_livre", null]]);
    expect(previsto.enjoeiDescartado?.url).toBe("b");
  });

  it("pergunta o estoque só quando a peça que sai foi vendida e a que fica tem unidades", () => {
    expect(preverJuncao(peca({}), peca({}), false).confirmarEstoque).toBe(false);
    expect(preverJuncao(peca({}), peca({}), true).confirmarEstoque).toBe(true);
    expect(preverJuncao(peca({ quantidade: 0 }), peca({}), false).confirmarEstoque).toBe(true);
    expect(preverJuncao(peca({ quantidade: 0 }), peca({ quantidade: 0 }), true).confirmarEstoque).toBe(false);
  });
});
