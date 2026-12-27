import { describe, expect, it } from "vitest";
import { candidatas, maisParecidas, preverJuncao, semelhanca, type PecaDaJuncao } from "./juncao";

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

describe("sugestões num catálogo grande", () => {
  type Peca = { id: string; titulo: string };

  /** Como o PostgREST, nunca devolve mais de 1.000 linhas. `falha` recusa a consulta que começa naquela linha. */
  function catalogo(pecas: Peca[], falha?: number) {
    return {
      from: () => ({
        select: () => ({
          order: () => ({
            range: async (inicio: number, fim: number) => inicio === falha
              ? { data: null, count: null, error: { code: "57014" } }
              : { data: pecas.slice(inicio, Math.min(fim + 1, inicio + 1000)), count: pecas.length, error: null },
          }),
          in: (_: string, ids: string[]) => ({
            overrideTypes: async () => ({ data: pecas.filter(({ id }) => ids.includes(id)), error: null }),
          }),
        }),
      }),
    } as unknown as Parameters<typeof candidatas>[0];
  }

  const importada = { id: "importada", titulo: "Jaqueta Jeans Vintage" };
  const outras = Array.from({ length: 2878 }, (_, i) => ({ id: `peca-${i}`, titulo: `Vestido floral ${i}` }));

  it("acha a peça parecida mesmo que ela seja a última de 2.880", async () => {
    const manual = { id: "manual", titulo: "Jaqueta jeans" };

    expect(await candidatas(catalogo([importada, ...outras, manual]), importada, "")).toEqual({ pecas: [manual], temMais: false });
  });

  it("não sugere nada quando não há título parecido", async () => {
    expect(await candidatas(catalogo([importada, ...outras]), importada, "")).toEqual({ pecas: [], temMais: false });
  });

  it.each([0, 2000])("avisa a falha se a consulta a partir da linha %i não responde", async (linha) => {
    expect(await candidatas(catalogo([importada, ...outras], linha), importada, "")).toBeNull();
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
