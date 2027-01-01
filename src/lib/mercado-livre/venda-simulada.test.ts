import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { lerVendaSimulada } from "./mock";

describe("venda anterior simulada", () => {
  it("só aceita o cookie do próprio vendedor", () => {
    expect(lerVendaSimulada("user-1.1798553100000", "user-1")).toBe("1798553100000");
    expect(lerVendaSimulada("user-2.1798553100000", "user-1")).toBeNull();
    expect(lerVendaSimulada("user-1.agora", "user-1")).toBeNull();
  });

  it("não guarda a venda na memória do processo", () => {
    const fonte = readFileSync(resolve(__dirname, "mock.ts"), "utf8");
    expect(fonte).not.toMatch(/vendasAnteriores|guardarVendaSimulada/);
  });
});
