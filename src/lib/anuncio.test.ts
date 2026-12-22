import { describe, expect, it } from "vitest";
import { nomeCanal, nomeStatusAnuncio } from "./anuncio";

describe("nomeCanal", () => {
  it("mostra o canal em português", () => {
    expect(nomeCanal("mercado_livre")).toBe("Mercado Livre");
    expect(nomeCanal("amazon")).toBe("Amazon");
    expect(nomeCanal("enjoei")).toBe("Enjoei");
  });
});

describe("nomeStatusAnuncio", () => {
  it("mostra o status em português, com inicial maiúscula", () => {
    expect(nomeStatusAnuncio("ativo")).toBe("Ativo");
    expect(nomeStatusAnuncio("pausado")).toBe("Pausado");
    expect(nomeStatusAnuncio("encerrado")).toBe("Encerrado");
  });
});
