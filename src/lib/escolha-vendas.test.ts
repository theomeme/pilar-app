import { describe, expect, it } from "vitest";
import { textoDaPrimeiraOpcao } from "./escolha-vendas";

describe("textoDaPrimeiraOpcao", () => {
  it("sem conferência e sem corte, fala da importação", () => {
    expect(textoDaPrimeiraOpcao({ desde: null, importadaEm: "2026-12-25T17:00:00Z" })).toEqual({
      titulo: "Desde a importação, em 25/12/2026",
      explicacao: "Escolha se você não ajustou as quantidades à mão.",
    });
  });

  it("com ponto de partida, mostra a data e a hora de onde as vendas serão descontadas", () => {
    expect(textoDaPrimeiraOpcao({
      desde: "2026-12-29T17:05:00Z",
      importadaEm: "2026-12-25T17:00:00Z",
    })).toEqual({
      titulo: "Desde 29/12/2026, 14:05",
      explicacao: "Desconta as vendas que ficaram pendentes. Escolha se você não ajustou as quantidades à mão.",
    });
  });
});
