import { describe, expect, it } from "vitest";
import { canaisDaPeca, precoVendaDaPeca, textoStatusEstoque, textoUnidades } from "./catalogo";

describe("catalogo", () => {
  it("escolhe o preço do Mercado Livre ativo antes dos outros canais", () => {
    expect(
      precoVendaDaPeca([
        { canal: "enjoei", status: "ativo", preco_centavos: 21000 },
        { canal: "mercado_livre", status: "pausado", preco_centavos: 18000 },
        { canal: "mercado_livre", status: "ativo", preco_centavos: 19000 },
      ]),
    ).toBe(19000);
  });

  it("fica sem preço quando nenhum anúncio tem valor", () => {
    expect(precoVendaDaPeca([{ canal: "enjoei", status: "ativo", preco_centavos: null }])).toBeNull();
  });

  it("lista os canais na ordem Mercado Livre, Enjoei e Amazon", () => {
    expect(canaisDaPeca([{ canal: "enjoei" }, { canal: "mercado_livre" }])).toEqual([
      "mercado_livre",
      "enjoei",
    ]);
  });

  it("escreve unidade e status de estoque", () => {
    expect(textoUnidades(1)).toBe("1 unidade");
    expect(textoUnidades(2)).toBe("2 unidades");
    expect(textoStatusEstoque(1)).toBe("Em estoque");
    expect(textoStatusEstoque(0)).toBe("Sem estoque");
  });
});
