// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiFalsa, pedidoFalso, type PedidoFalso } from "@/testes/mercado-livre-falso";
import { buscarPedido, listarPedidosAtualizados } from "./pedidos";

const DE = new Date("2026-12-26T06:00:00Z");
const ATE = new Date("2026-12-26T18:00:00Z");

beforeEach(() => {
  vi.stubEnv("ML_MOCK", "");
  vi.stubEnv("VERCEL_ENV", "");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function apiCom(...pedidos: PedidoFalso[]) {
  const pedido = vi.fn<(url: string | URL, opcoes?: RequestInit) => Promise<Response>>(apiFalsa([], [], pedidos));
  vi.stubGlobal("fetch", pedido);
  return pedido;
}
const respondendo = (corpo: BodyInit, status: number) => vi.stubGlobal("fetch", vi.fn(async () => new Response(corpo, { status })));

describe("buscarPedido", () => {
  it("lê só o que a baixa usa, sem nada do comprador", async () => {
    const chamada = apiCom(pedidoFalso(2000003508419013, {
      date_closed: "2026-12-26T08:15:30.000-04:00",
      order_items: [{ item: { id: "MLB1" }, quantity: 2, unit_price: 35.9 }],
    }));

    expect(await buscarPedido("2000003508419013", "token")).toEqual({
      id: "2000003508419013",
      vendedorId: "1001",
      situacao: "pago",
      fechadoEm: "2026-12-26T12:15:30.000Z",
      itens: [{ itemId: "MLB1", quantidade: 2, brutoCentavos: 7180 }],
    });
    expect(chamada.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("variações do mesmo anúncio contam juntas, e anúncios diferentes, separados", async () => {
    apiCom(pedidoFalso(200, {
      order_items: [
        { item: { id: "MLB1", variation_id: 1 }, quantity: 1, unit_price: 100 },
        { item: { id: "MLB2" }, quantity: 1, unit_price: 80 },
        { item: { id: "MLB1", variation_id: 2 }, quantity: 2, unit_price: 90 },
      ],
    }));

    expect(await buscarPedido("200", "token")).toMatchObject({
      itens: [
        { itemId: "MLB1", quantidade: 3, brutoCentavos: 28000 },
        { itemId: "MLB2", quantidade: 1, brutoCentavos: 8000 },
      ],
    });
  });

  it.each([
    ["paid", "pago"],
    ["partially_refunded", "pago"],
    ["cancelled", "cancelado"],
    ["confirmed", "outra"],
    ["payment_required", "outra"],
    ["payment_in_process", "outra"],
    ["partially_paid", "outra"],
    ["invalid", "outra"],
  ])("status %s é um pedido na situação %s", async (status, situacao) => {
    apiCom(pedidoFalso(200, { status }));

    expect(await buscarPedido("200", "token")).toMatchObject({ situacao });
  });

  it("um pedido que ainda não fechou não precisa de data", async () => {
    apiCom({ ...pedidoFalso(200, { status: "payment_required" }), date_closed: null });

    expect(await buscarPedido("200", "token")).toEqual({ id: "200", vendedorId: "1001", situacao: "outra" });
  });

  it("aceita a resposta parcial (206)", async () => {
    respondendo(JSON.stringify(pedidoFalso(200)), 206);

    expect(await buscarPedido("200", "token")).toMatchObject({ situacao: "pago" });
  });

  it.each([
    [401, "reconectar"],
    [403, "sem_permissao"],
    [404, "falha"],
    [429, "temporario"],
    [500, "temporario"],
    [503, "temporario"],
  ])("a resposta %d vira o código %s", async (status, codigo) => {
    respondendo(JSON.stringify({ code: "PA_UNAUTHORIZED_RESULT_FROM_POLICIES" }), status);

    await expect(buscarPedido("200", "token")).rejects.toMatchObject({ codigo });
  });

  it("sem resposta, ou com uma página no lugar do JSON, a falha é temporária", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new DOMException("passou do tempo", "TimeoutError"))));
    await expect(buscarPedido("200", "token")).rejects.toMatchObject({ codigo: "temporario" });

    respondendo("<html>manutenção</html>", 200);
    await expect(buscarPedido("200", "token")).rejects.toMatchObject({ codigo: "temporario" });
  });

  it("pedido pago sem date_closed usa a data de criação", async () => {
    respondendo(JSON.stringify({
      ...pedidoFalso(200),
      date_closed: null,
      date_created: "2026-12-26T11:00:00.000Z",
    }), 200);

    await expect(buscarPedido("200", "token")).resolves.toMatchObject({
      situacao: "pago",
      fechadoEm: "2026-12-26T11:00:00.000Z",
    });
  });

  it.each([
    ["sem a data em que fechou nem a de criação", { date_closed: null, date_created: null }],
    ["sem itens", { order_items: [] }],
    ["sem quantidade", { order_items: [{ item: { id: "MLB1" }, quantity: 0, unit_price: 100 }] }],
    ["sem o vendedor", { seller: undefined }],
  ])("não aceita um pedido pago %s", async (_, faltando) => {
    respondendo(JSON.stringify({ ...pedidoFalso(200), ...faltando }), 200);

    await expect(buscarPedido("200", "token")).rejects.toMatchObject({ codigo: "pedido_ilegivel" });
  });
});

describe("listarPedidosAtualizados", () => {
  const ids = async (ate: Date | null = ATE) =>
    [...new Set((await listarPedidosAtualizados("1001", DE, ate, "token")).map((pedido) => pedido?.id))];
  /** Um pedido por minuto a partir das 8h. */
  const deMinutoEmMinuto = (quantos: number) =>
    Array.from({ length: quantos }, (_, i) =>
      pedidoFalso(i + 1, { date_last_updated: new Date(Date.parse("2026-12-26T08:00:00Z") + i * 60_000).toISOString() }));

  it("pede só a janela, e sem a data final quando ela vai até agora", async () => {
    const chamada = apiCom();
    await ids();
    await ids(null);

    const filtros = chamada.mock.calls.map(([url]) => Object.fromEntries(new URL(url).searchParams));
    expect(filtros[0]).toMatchObject({
      seller: "1001",
      "order.date_last_updated.from": "2026-12-26T06:00:00.000-00:00",
      "order.date_last_updated.to": "2026-12-26T18:00:00.000-00:00",
    });
    expect(filtros[1]).not.toHaveProperty("order.date_last_updated.to");
  });

  it.each([0, 1, 50, 51, 90, 91, 230])("traz os %d pedidos da janela", async (quantos) => {
    apiCom(...deMinutoEmMinuto(quantos));

    expect(await ids()).toHaveLength(quantos);
  });

  it("não perde nenhum quando pedidos mudam entre uma página e outra", async () => {
    const pedidos = deMinutoEmMinuto(120);
    const responder = apiFalsa([], [], pedidos);
    let mudaram = 0;
    vi.stubGlobal("fetch", vi.fn(async (url: URL) => {
      const pagina = await responder(url);
      // Três pedidos que acabaram de ser lidos mudam de novo e saem da janela.
      for (const pedido of pedidos.slice(mudaram, (mudaram += 3))) pedido.date_last_updated = "2026-12-26T19:00:00Z";
      return pagina;
    }));

    expect(await ids()).toHaveLength(120);
  });

  it("um pedido ilegível não esconde os outros, e o log diz só o número dele", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    apiCom(pedidoFalso(1), pedidoFalso(2, { order_items: [] }), pedidoFalso(3));

    expect(await ids()).toEqual(["1", undefined, "3"]);
    expect(log.mock.calls).toEqual([["Mercado Livre: pedido 2 ilegível."]]);
  });

  it("se a resposta mudou de formato, falha em vez de dizer que não há vendas", async () => {
    respondendo(JSON.stringify({ orders: [] }), 200);

    await expect(ids()).rejects.toMatchObject({ codigo: "falha" });
  });
});

it("no modo simulado, o número é a hora da venda e nada vai ao Mercado Livre", async () => {
  vi.stubEnv("ML_MOCK", "1");
  const chamada = apiCom(pedidoFalso(1));

  expect(await buscarPedido(String(Date.parse("2026-12-29T14:05:00Z")), "token")).toEqual({
    id: "1798553100000",
    vendedorId: "1001",
    situacao: "pago",
    fechadoEm: "2026-12-29T14:05:00.000Z",
    itens: [{ itemId: "MLB1001", quantidade: 1, brutoCentavos: 10000 }],
  });
  expect(await listarPedidosAtualizados("1001", DE, null, "token")).toEqual([]);
  expect(chamada).not.toHaveBeenCalled();
});

it("no modo simulado, a conferência só vê a venda anterior que recebeu, sem estado em memória", async () => {
  vi.stubEnv("ML_MOCK", "1");
  const em = String(Date.parse("2026-12-29T14:05:00Z"));

  expect(await listarPedidosAtualizados("1001", DE, null, "token", em)).toEqual([{
    id: em,
    vendedorId: "1001",
    situacao: "pago",
    fechadoEm: "2026-12-29T14:05:00.000Z",
    itens: [{ itemId: "MLB1001", quantidade: 1, brutoCentavos: 10000 }],
  }]);
  expect(await listarPedidosAtualizados("1001", DE, null, "token")).toEqual([]);
});
