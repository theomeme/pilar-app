import { describe, expect, it } from "vitest";
import { textoPecasEmEstoque } from "./estoque";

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
