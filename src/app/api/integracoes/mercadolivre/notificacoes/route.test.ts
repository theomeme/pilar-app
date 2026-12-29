// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const processarPedido = vi.hoisted(() => vi.fn());
const depois = vi.hoisted(() => [] as (() => Promise<void>)[]);
vi.mock("@/lib/sincronizacao/vendas", () => ({ processarPedido }));
vi.mock("next/server", () => ({ after: (tarefa: () => Promise<void>) => depois.push(tarefa) }));

const AVISO = {
  _id: "aviso-1",
  topic: "orders_v2",
  resource: "/orders/2000003508419013",
  user_id: 1001,
  application_id: 1234567890123456,
  attempts: 1,
  sent: "2026-12-29T15:16:00.000Z",
  received: "2026-12-29T15:16:00.000Z",
};

const avisar = (corpo: unknown, cabecalhos: Record<string, string> = {}) =>
  POST(new Request("https://pilar.test/api/integracoes/mercadolivre/notificacoes", {
    method: "POST",
    headers: cabecalhos,
    body: typeof corpo === "string" ? corpo : JSON.stringify(corpo),
  }));

describe("avisos do Mercado Livre", () => {
  beforeEach(() => {
    processarPedido.mockReset().mockResolvedValue({ vendas: 1, falhas: 0 });
    depois.length = 0;
    vi.stubEnv("ML_CLIENT_ID", "1234567890123456");
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("responde 200 antes de qualquer consulta, e só depois processa o pedido", async () => {
    expect((await avisar(AVISO)).status).toBe(200);
    expect(processarPedido).not.toHaveBeenCalled();

    await depois[0]();
    expect(processarPedido).toHaveBeenCalledExactlyOnceWith("2000003508419013", { lojaId: "1001" });
  });

  it.each([
    ["de outro aplicativo", { application_id: 999 }],
    ["sem aplicativo", { application_id: undefined }],
    ["de outro assunto", { topic: "items" }],
    ["com um endereço no lugar do pedido", { resource: "https://exemplo.test/orders/1" }],
    ["com outro caminho", { resource: "/orders/1/../../users/me" }],
    ["com um pedido que não é número", { resource: "/orders/abc" }],
    ["com algo depois do número", { resource: "/orders/1?seller=2" }],
    ["sem a loja", { user_id: undefined }],
    ["com uma loja que não é número", { user_id: "1001,user_id.neq.0" }],
  ])("um aviso %s recebe 200 e não faz nada", async (_, mudanca) => {
    expect((await avisar({ ...AVISO, ...mudanca })).status).toBe(200);
    expect(depois).toEqual([]);
  });

  it.each([
    ["vazio", ""],
    ["que não é JSON", "resource=/orders/1"],
    ["null", "null"],
    ["com mais de 4 KB", JSON.stringify({ ...AVISO, sobra: "x".repeat(4096) })],
  ])("um corpo %s recebe 200 e não faz nada", async (_, corpo) => {
    expect((await avisar(corpo)).status).toBe(200);
    expect(depois).toEqual([]);
  });

  it("nem lê um corpo que se anuncia grande demais", async () => {
    expect((await avisar(AVISO, { "content-length": "5000" })).status).toBe(200);
    expect(depois).toEqual([]);
  });

  it("sem ML_CLIENT_ID não aceita nenhum aviso, nem com o aplicativo vazio", async () => {
    vi.stubEnv("ML_CLIENT_ID", "");

    for (const application_id of [AVISO.application_id, 0, "", null]) await avisar({ ...AVISO, application_id });

    expect(depois).toEqual([]);
  });

  it("reconhece o aplicativo de número maior que o inteiro exato do JavaScript", async () => {
    vi.stubEnv("ML_CLIENT_ID", "9876543210987655");

    await avisar(JSON.stringify(AVISO).replace("1234567890123456", "9876543210987655"));

    expect(depois).toHaveLength(1);
  });

  it("se o processamento nem começa, o erro vai para o log e não derruba a rota", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    processarPedido.mockRejectedValue(new Error("SUPABASE_SYNC_KEY não é uma chave secreta"));
    await avisar(AVISO);

    await expect(depois[0]()).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledExactlyOnceWith(
      "Sincronização: aviso de pedido não processado (SUPABASE_SYNC_KEY não é uma chave secreta).",
    );
  });
});
