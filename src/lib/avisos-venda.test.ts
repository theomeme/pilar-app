import { describe, expect, it, vi } from "vitest";
import { buscarAvisosDeVenda } from "./avisos-venda";

function clienteCom(resposta: { data: unknown; count: number | null; error: unknown }) {
  const consulta = {
    select: vi.fn(() => consulta),
    eq: vi.fn(() => consulta),
    in: vi.fn(() => consulta),
    order: vi.fn(() => consulta),
    limit: vi.fn(() => consulta),
    overrideTypes: vi.fn(async () => resposta),
  };
  const cliente = { from: vi.fn(() => consulta) } as unknown as Parameters<typeof buscarAvisosDeVenda>[0];
  return { cliente, consulta };
}

const evento = (acao: string, quantidade: number, quantidade_baixada: number) => ({
  id: "e1",
  acao,
  anuncios: { titulo: "Jaqueta do anúncio", produtos: { id: "peca-1", titulo: "Jaqueta" } },
  pedidos: { quantidade, quantidade_baixada, vendido_em: "2026-12-28T12:00:00+00:00" },
});

describe("buscarAvisosDeVenda", () => {
  it("lista só as vendas que o vendedor ainda não conferiu, com o total além das que vieram", async () => {
    const { cliente, consulta } = clienteCom({ data: [evento("venda_cancelada", 1, 1)], count: 45, error: null });

    expect(await buscarAvisosDeVenda(cliente)).toEqual({
      lista: [{
        eventoId: "e1",
        pecaId: "peca-1",
        titulo: "Jaqueta",
        vendidoEm: "2026-12-28T12:00:00+00:00",
        texto: "A venda foi cancelada. Se a peça voltou, acerte o estoque.",
      }],
      total: 45,
    });
    expect(consulta.eq).toHaveBeenCalledExactlyOnceWith("status", "alerta_manual");
    // Sem este filtro entrariam também os alertas do Enjoei, que já estão entre os anúncios para pausar.
    expect(consulta.in).toHaveBeenCalledExactlyOnceWith("acao", ["venda_sem_estoque", "venda_cancelada"]);
    expect(consulta.limit).toHaveBeenCalledWith(20);
  });

  it.each([
    ["venda_sem_estoque", 1, 0, /^Faltou 1 unidade no estoque\./],
    ["venda_sem_estoque", 3, 1, /^Faltaram 2 unidades no estoque\./],
    ["venda_cancelada", 3, 1, /Se a peça voltou, acerte o estoque\.$/],
    ["venda_cancelada", 1, 0, /^A venda foi cancelada e não alterou o estoque\.$/],
  ])("%s de %d, com %d descontadas", async (acao, quantidade, baixada, texto) => {
    const { cliente } = clienteCom({ data: [evento(acao, quantidade, baixada)], count: 1, error: null });

    expect((await buscarAvisosDeVenda(cliente))?.lista[0].texto).toMatch(texto);
  });

  it("com a peça excluída, mostra o título do anúncio", async () => {
    const semPeca = evento("venda_cancelada", 1, 1);
    const { cliente } = clienteCom({
      data: [{ ...semPeca, anuncios: { ...semPeca.anuncios, produtos: null } }],
      count: 1,
      error: null,
    });

    expect((await buscarAvisosDeVenda(cliente))?.lista[0]).toMatchObject({ pecaId: null, titulo: "Jaqueta do anúncio" });
  });

  it("devolve null quando a consulta falha", async () => {
    const { cliente } = clienteCom({ data: null, count: null, error: { message: "falhou" } });

    expect(await buscarAvisosDeVenda(cliente)).toBeNull();
  });
});
