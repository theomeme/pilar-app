// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const processarSincronizacao = vi.hoisted(() => vi.fn());
const processarAlertasPausa = vi.hoisted(() => vi.fn());
vi.mock("@/lib/sincronizacao/alertas-pausa", () => ({ processarAlertasPausa }));
vi.mock("@/lib/sincronizacao/processar", () => ({ processarSincronizacao }));

const SEGREDO = "segredo-ficticio-do-agendamento";

const chamar = (autorizacao?: string) =>
  POST(
    new Request("https://pilar.test/api/sincronizacao/processar", {
      method: "POST",
      headers: autorizacao === undefined ? {} : { authorization: autorizacao },
    }),
  );

describe("rota do agendamento", () => {
  beforeEach(() => {
    processarSincronizacao.mockReset().mockResolvedValue({ contas: 1, adiadas: 0, falhas: 0 });
    vi.stubEnv("SYNC_SECRET", SEGREDO);
    vi.stubEnv("ALERTAS_PAUSA_EMAIL", "");
    processarAlertasPausa.mockReset();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("com o segredo certo, sincroniza e responde só com contagens", async () => {
    const resposta = await chamar(`Bearer ${SEGREDO}`);

    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toEqual({ contas: 1, adiadas: 0, falhas: 0 });
    expect(processarSincronizacao).toHaveBeenCalledWith();
  });

  it.each([
    ["sem cabeçalho", undefined],
    ["com outro segredo", "Bearer outro-segredo-ficticio-de-teste-"],
    ["com o segredo sem Bearer", SEGREDO],
    ["só com Bearer", "Bearer "],
  ])("%s, recusa sem sincronizar", async (_, autorizacao) => {
    expect((await chamar(autorizacao)).status).toBe(401);
    expect(processarSincronizacao).not.toHaveBeenCalled();
  });

  it.each(["", "  "])("sem SYNC_SECRET (%j) a rota não existe, nem para um Bearer vazio", async (vazio) => {
    vi.stubEnv("SYNC_SECRET", vazio);

    for (const autorizacao of [undefined, "Bearer ", "Bearer"]) {
      expect((await chamar(autorizacao)).status).toBe(404);
    }
    expect(processarSincronizacao).not.toHaveBeenCalled();
  });

  it("uma falha do e-mail não muda o resultado das pausas", async () => {
    vi.stubEnv("ALERTAS_PAUSA_EMAIL", "1");
    vi.spyOn(console, "error").mockImplementation(() => {});
    processarAlertasPausa.mockRejectedValue(new Error("falha de envio"));
    const resposta = await chamar(`Bearer ${SEGREDO}`);
    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toEqual({ contas: 1, adiadas: 0, falhas: 0, alertasPausa: { erro: "falha" } });
  });

  it("se a sincronização nem começa, responde 500 para o histórico do agendamento mostrar", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    processarSincronizacao.mockRejectedValue(new Error("sincronizacao_conta: 42501"));

    const resposta = await chamar(`Bearer ${SEGREDO}`);

    expect(resposta.status).toBe(500);
    expect(await resposta.json()).toEqual({ erro: "falha" });
  });
});
