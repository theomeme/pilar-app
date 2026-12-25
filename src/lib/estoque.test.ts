import { describe, expect, it } from "vitest";
import { textoImportacao, textoPecasEmEstoque, textoPecasPausadas, textoPecasSemPreco } from "./estoque";

describe("textoPecasEmEstoque", () => {
  it("usa o singular quando há uma peça", () => {
    expect(textoPecasEmEstoque(1)).toBe("1 peça em estoque");
  });

  it("usa o plural com zero peças", () => {
    expect(textoPecasEmEstoque(0)).toBe("0 peças em estoque");
  });

  it("usa o plural com várias peças", () => {
    expect(textoPecasEmEstoque(2)).toBe("2 peças em estoque");
    expect(textoPecasEmEstoque(3)).toBe("3 peças em estoque");
  });
});

describe("textoPecasSemPreco", () => {
  it("usa o singular quando uma peça ficou de fora", () => {
    expect(textoPecasSemPreco(1)).toBe("1 peça ficou de fora do total.");
  });

  it("usa o plural com várias peças", () => {
    expect(textoPecasSemPreco(3)).toBe("3 peças ficaram de fora do total.");
  });
});

describe("textoPecasPausadas", () => {
  it("usa o singular e o plural", () => {
    expect(textoPecasPausadas(1)).toBe("1 peça pausada fora do total");
    expect(textoPecasPausadas(320)).toBe("320 peças pausadas fora do total");
  });
});

describe("textoImportacao", () => {
  it("diz quantos anúncios entraram e quantos foram atualizados", () => {
    expect(textoImportacao(2, 0)).toBe("2 anúncios entraram e 0 foram atualizados.");
    expect(textoImportacao(1, 1)).toBe("1 anúncio entrou e 1 foi atualizado.");
  });

  it("avisa quando algum anúncio ficou de fora", () => {
    expect(textoImportacao(416, 0, 1)).toBe(
      "416 anúncios entraram e 0 foram atualizados. 1 ficou de fora. Tente importar de novo.",
    );
    expect(textoImportacao(1, 2, 7)).toBe(
      "1 anúncio entrou e 2 foram atualizados. 7 ficaram de fora. Tente importar de novo.",
    );
  });
});
