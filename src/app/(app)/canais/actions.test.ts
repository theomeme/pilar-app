import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configurarSincronizacao, sincronizarAgora } from "./actions";

const mocks = vi.hoisted(() => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
  revalidatePath: vi.fn(),
  createClient: vi.fn(),
  processarSincronizacao: vi.fn(),
}));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/sincronizacao/processar", () => ({ processarSincronizacao: mocks.processarSincronizacao }));

const rpc = vi.fn();

function entrar(user: { id: string } | null) {
  mocks.createClient.mockResolvedValue({ auth: { getUser: async () => ({ data: { user } }) }, rpc });
}

describe("sincronização em Canais", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rpc.mockResolvedValue({ error: null });
    mocks.processarSincronizacao.mockResolvedValue({ contas: 1, adiadas: 0, falhas: 0 });
    vi.stubEnv("ML_MOCK", "1");
    vi.stubEnv("VERCEL_ENV", "preview");
    entrar({ id: "user-1" });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("exige login", async () => {
    entrar(null);

    await expect(configurarSincronizacao("vendas", true)).rejects.toThrow("REDIRECT:/login");
    await expect(sincronizarAgora()).rejects.toThrow("REDIRECT:/login");
    expect(rpc).not.toHaveBeenCalled();
    expect(mocks.processarSincronizacao).not.toHaveBeenCalled();
  });

  it.each([
    ["vendas", true, { p_vendas: true }],
    ["vendas", false, { p_vendas: false }],
    ["pausa", true, { p_pausa: true }],
    ["pausa", false, { p_pausa: false }],
  ] as const)("%s, ligar = %s: salva só essa opção", async (opcao, ligar, parametros) => {
    await expect(configurarSincronizacao(opcao, ligar)).resolves.toHaveProperty("ok");

    expect(rpc).toHaveBeenCalledExactlyOnceWith("configurar_sincronizacao", parametros);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/canais");
  });

  it("se o banco recusa, avisa e não diz que mudou", async () => {
    rpc.mockResolvedValue({ error: { message: "conta_nao_encontrada" } });

    await expect(configurarSincronizacao("vendas", true)).resolves.toEqual({
      erro: "Não foi possível salvar. Tente de novo.",
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  describe("sincronizar agora", () => {
    it("roda só a conta de quem clicou", async () => {
      await expect(sincronizarAgora()).resolves.toEqual({ ok: "Sincronização concluída." });
      expect(mocks.processarSincronizacao).toHaveBeenCalledExactlyOnceWith({ userId: "user-1" });
    });

    it.each([
      ["fora do modo simulado", "", "preview"],
      ["em produção, mesmo com ML_MOCK=1", "1", "production"],
    ])("não roda %s", async (_, mock, ambiente) => {
      vi.stubEnv("ML_MOCK", mock);
      vi.stubEnv("VERCEL_ENV", ambiente);

      await expect(sincronizarAgora()).resolves.toHaveProperty("erro");
      expect(mocks.processarSincronizacao).not.toHaveBeenCalled();
    });

    it("avisa quando a conta falhou ou a rotina nem começou", async () => {
      const erro = { erro: "Não foi possível sincronizar. Tente de novo." };

      mocks.processarSincronizacao.mockResolvedValueOnce({ contas: 1, adiadas: 0, falhas: 1 });
      await expect(sincronizarAgora()).resolves.toEqual(erro);
      mocks.processarSincronizacao.mockRejectedValueOnce(new Error("SUPABASE_SYNC_KEY não é uma chave secreta"));
      await expect(sincronizarAgora()).resolves.toEqual(erro);
    });
  });
});
