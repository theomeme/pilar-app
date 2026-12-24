import { describe, expect, it } from "vitest";
import { lerTema } from "./tema";

describe("lerTema", () => {
  it.each(["sistema", "claro", "escuro"])("mantém a escolha %s", (valor) => {
    expect(lerTema(valor)).toBe(valor);
  });

  it("segue o sistema quando o vendedor ainda não escolheu", () => {
    expect(lerTema(undefined)).toBe("sistema");
  });

  it.each(["", "roxo", "Escuro"])("segue o sistema quando o cookie traz o valor estranho %j", (valor) => {
    expect(lerTema(valor)).toBe("sistema");
  });
});
