// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { ErroMercadoLivre } from "@/lib/mercado-livre/oauth";
import { processarSincronizacao, type Etapa } from "./processar";

const etapas = vi.hoisted(() => ({ vendas: vi.fn(), pausas: vi.fn() }));
vi.mock("./vendas", () => ({ processarVendas: etapas.vendas }));
vi.mock("./pausas", () => ({ processarPausas: etapas.pausas }));

const conta = (nome: string, vendas: boolean, pausa: boolean) => ({
  conta_id: `conta-${nome}`,
  user_id: `user-${nome}`,
  vendas_ativas: vendas,
  pausa_ativa: pausa,
});

describe("processarSincronizacao", () => {
  let consultas: URL[];
  let log: MockInstance<typeof console.error>;
  let feito: string[];

  /** O que o Supabase devolve para a lista de contas. */
  function contasNoBanco(...contas: object[]) {
    vi.stubGlobal("fetch", vi.fn(async (url: string | URL) => {
      consultas.push(new URL(url));
      return Response.json(new URL(url).pathname.endsWith("/contas_com_pausas_em_verificacao") ? [] : contas);
    }));
  }

  beforeEach(() => {
    consultas = [];
    feito = [];
    const anotar = (nome: string): Etapa => async (_, { conta_id }) => void feito.push(`${nome} ${conta_id}`);
    etapas.vendas.mockReset().mockImplementation(anotar("vendas"));
    etapas.pausas.mockReset().mockImplementation(anotar("pausas"));
    log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://pilar.supabase.co");
    vi.stubEnv("SUPABASE_SYNC_KEY", "sb_secret_teste_ficticio");
    vi.stubEnv("SYNC_VENDAS", "1");
    vi.stubEnv("SYNC_PAUSA", "1");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("com as variáveis vazias não consulta nada, nem precisa da chave", async () => {
    vi.stubEnv("SYNC_VENDAS", "");
    vi.stubEnv("SYNC_PAUSA", "");
    vi.stubEnv("SUPABASE_SYNC_KEY", "");
    contasNoBanco(conta("a", true, true));

    await expect(processarSincronizacao()).resolves.toEqual({ contas: 0, adiadas: 0, falhas: 0 });
    expect(consultas).toEqual([]);
  });

  it("cada conta roda só o que o vendedor ligou, com as vendas antes das pausas", async () => {
    contasNoBanco(conta("a", true, true), conta("b", false, true));

    await expect(processarSincronizacao()).resolves.toEqual({ contas: 2, adiadas: 0, falhas: 0 });
    expect(feito).toEqual(["vendas conta-a", "pausas conta-a", "pausas conta-b"]);
    expect(consultas[0].searchParams.get("or")).toBe("(vendas_ativas.is.true,pausa_ativa.is.true)");
  });

  it("volta a conferir uma escrita que saiu antes de o vendedor desligar a pausa", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string | URL) => new URL(url).pathname.includes("/rpc/")
      ? Response.json([{ conta_id: "conta-b", user_id: "user-b" }])
      : Response.json([conta("a", true, true)])));
    await processarSincronizacao();
    expect(feito).toEqual(["vendas conta-a", "pausas conta-a", "pausas conta-b"]);
  });

  it("não roda uma opção que o vendedor ligou mas o ambiente ainda não liberou", async () => {
    vi.stubEnv("SYNC_PAUSA", "");
    contasNoBanco(conta("a", true, true));

    await processarSincronizacao();

    expect(feito).toEqual(["vendas conta-a"]);
    expect(consultas[0].searchParams.get("or")).toBe("(vendas_ativas.is.true)");
  });

  it("com um vendedor, busca só a conta dele", async () => {
    contasNoBanco(conta("a", true, false));

    await processarSincronizacao({ userId: "user-a" });

    expect(consultas[0].searchParams.get("user_id")).toBe("eq.user-a");
  });

  it("passa a venda anterior simulada para a conferência daquele vendedor", async () => {
    contasNoBanco(conta("a", true, false));
    etapas.vendas.mockResolvedValueOnce("descontada");

    await expect(processarSincronizacao({ userId: "user-a", vendaSimuladaEm: "1798553100000" }))
      .resolves.toMatchObject({ vendaSimulada: "descontada" });
    expect(etapas.vendas).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ user_id: "user-a" }), expect.any(Number), "1798553100000");
  });

  it("a falha de uma conta não para as outras, e o log leva só o código", async () => {
    contasNoBanco(conta("a", true, true), conta("b", true, false), conta("c", true, false));
    etapas.vendas
      .mockRejectedValueOnce(new ErroMercadoLivre("invalid_grant"))
      .mockRejectedValueOnce(new TypeError("token-secreto do vendedor"));

    await expect(processarSincronizacao()).resolves.toEqual({ contas: 3, adiadas: 0, falhas: 2 });
    expect(feito).toEqual(["pausas conta-a", "vendas conta-c"]);
    expect(log.mock.calls.flat()).toEqual([
      "Sincronização: vendas da conta conta-a falhou (invalid_grant).",
      "Sincronização: vendas da conta conta-b falhou (TypeError).",
    ]);
  });

  it("depois de 40 segundos deixa as outras contas para a próxima vez", async () => {
    vi.useFakeTimers();
    contasNoBanco(conta("a", true, false), conta("b", true, false), conta("c", true, false));
    etapas.vendas.mockImplementationOnce(async () => void vi.advanceTimersByTime(40_000));

    await expect(processarSincronizacao()).resolves.toEqual({ contas: 1, adiadas: 2, falhas: 0 });
    expect(consultas[0].searchParams.get("order")).toBe("vendas_conferidas_em.asc.nullsfirst");
  });

  it("se a lista de contas não vem, avisa quem chamou", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ code: "42501", message: "permission denied" }, { status: 403 })));

    await expect(processarSincronizacao()).rejects.toThrow("sincronizacao_conta: 42501");
  });
});
