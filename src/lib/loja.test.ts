import { describe, expect, it } from "vitest";
import { identificacao } from "./loja";

describe("identificação no topo", () => {
  it("usa o nome da loja quando o vendedor escolheu um", () => {
    expect(identificacao({ email: "ana.souza@exemplo.com", user_metadata: { name: " Brechó Aurora " } }))
      .toEqual({ nome: "Brechó Aurora", iniciais: "BA" });
  });

  it.each([[undefined], [{ name: "  " }], [{ name: 42 }]])("sem nome (%o), usa o começo do e-mail", (user_metadata) => {
    expect(identificacao({ email: "ana.souza@exemplo.com", user_metadata })).toEqual({ nome: "ana.souza", iniciais: "AS" });
  });
});
