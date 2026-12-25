import { describe, expect, it, vi } from "vitest";
import { buscarPausasPendentes } from "./pausas";

function clienteCom(resposta: { data: unknown; error: unknown }) {
  const filtros: [string, unknown][] = [];
  const consulta = {
    select: vi.fn(() => consulta),
    eq: vi.fn((coluna: string, valor: unknown) => {
      filtros.push([coluna, valor]);
      return consulta;
    }),
    order: vi.fn(async () => resposta),
  };
  const cliente = { from: vi.fn(() => consulta) } as unknown as Parameters<typeof buscarPausasPendentes>[0];
  return { cliente, filtros };
}

describe("buscarPausasPendentes", () => {
  it("lista cada anúncio ativo das peças sem estoque", async () => {
    const { cliente, filtros } = clienteCom({
      data: [{
        titulo: "Jaqueta",
        anuncios: [
          { id: "a1", canal: "mercado_livre", url: "https://ml.test/1" },
          { id: "a2", canal: "enjoei", url: null },
        ],
      }],
      error: null,
    });

    expect(await buscarPausasPendentes(cliente)).toEqual([
      { anuncioId: "a1", titulo: "Jaqueta", canal: "mercado_livre", url: "https://ml.test/1" },
      { anuncioId: "a2", titulo: "Jaqueta", canal: "enjoei", url: null },
    ]);
    expect(filtros).toEqual([["quantidade", 0], ["anuncios.status", "ativo"]]);
  });

  it("devolve null quando a consulta falha", async () => {
    const { cliente } = clienteCom({ data: null, error: { message: "falhou" } });

    expect(await buscarPausasPendentes(cliente)).toBeNull();
  });
});
