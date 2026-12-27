import { describe, expect, it, vi } from "vitest";
import { buscarPausasPendentes } from "./pausas";

function clienteCom(resposta: { data: unknown; count: number | null; error: unknown }) {
  const filtros: [string, unknown][] = [];
  const consulta = {
    select: vi.fn(() => consulta),
    eq: vi.fn((coluna: string, valor: unknown) => {
      filtros.push([coluna, valor]);
      return consulta;
    }),
    order: vi.fn(() => consulta),
    limit: vi.fn(() => consulta),
    overrideTypes: vi.fn(async () => resposta),
  };
  const cliente = { from: vi.fn(() => consulta) } as unknown as Parameters<typeof buscarPausasPendentes>[0];
  return { cliente, consulta, filtros };
}

describe("buscarPausasPendentes", () => {
  it("lista os anúncios ativos das peças sem estoque, com o total além dos que vieram", async () => {
    const { cliente, consulta, filtros } = clienteCom({
      data: [
        { id: "a1", canal: "mercado_livre", url: "https://ml.test/1", produtos: { titulo: "Jaqueta" } },
        { id: "a2", canal: "enjoei", url: null, produtos: { titulo: "Jaqueta" } },
      ],
      count: 45,
      error: null,
    });

    expect(await buscarPausasPendentes(cliente)).toEqual({
      lista: [
        { anuncioId: "a1", titulo: "Jaqueta", canal: "mercado_livre", url: "https://ml.test/1" },
        { anuncioId: "a2", titulo: "Jaqueta", canal: "enjoei", url: null },
      ],
      total: 45,
    });
    expect(filtros).toEqual([["status", "ativo"], ["produtos.quantidade", 0]]);
    expect(consulta.limit).toHaveBeenCalledWith(20);
  });

  it("devolve null quando a consulta falha", async () => {
    const { cliente } = clienteCom({ data: null, count: null, error: { message: "falhou" } });

    expect(await buscarPausasPendentes(cliente)).toBeNull();
  });
});
