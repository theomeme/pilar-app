import { describe, expect, it } from "vitest";
import { textoImportacao, textoPecasEmEstoque, textoPecasSemPreco } from "./estoque";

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

describe("textoImportacao", () => {
  it("diz quantos anúncios entraram e quantos foram atualizados", () => {
    expect(textoImportacao(2, 0)).toBe("2 anúncios entraram e 0 foram atualizados.");
    expect(textoImportacao(1, 1)).toBe("1 anúncio entrou e 1 foi atualizado.");
  });
});
