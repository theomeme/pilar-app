import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { configurarSincronizacao, ligarBaixaVendas, simularVenda, simularVendaAnterior, sincronizarAgora } from "./actions";

const mocks = vi.hoisted(() => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
  revalidatePath: vi.fn(),
  createClient: vi.fn(),
  processarSincronizacao: vi.fn(),
  processarPedido: vi.fn(),
}));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));
vi.mock("@/lib/sincronizacao/processar", () => ({ processarSincronizacao: mocks.processarSincronizacao }));
vi.mock("@/lib/sincronizacao/vendas", () => ({ processarPedido: mocks.processarPedido }));
const cookieStore = { get: vi.fn(), set: vi.fn() };
vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));

const rpc = vi.fn();

function entrar(user: { id: string } | null) {
  mocks.createClient.mockResolvedValue({ auth: { getUser: async () => ({ data: { user } }) }, rpc });
}

describe("sincronização em Canais", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rpc.mockResolvedValue({ error: null });
    mocks.processarSincronizacao.mockResolvedValue({ contas: 1, adiadas: 0, falhas: 0 });
    mocks.processarPedido.mockResolvedValue({ vendas: 1, falhas: 0 });
    vi.stubEnv("ML_MOCK", "1");
    vi.stubEnv("VERCEL_ENV", "preview");
    entrar({ id: "user-1" });
    cookieStore.get.mockReturnValue(undefined);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("exige login", async () => {
    entrar(null);

    await expect(configurarSincronizacao("vendas", true)).rejects.toThrow("REDIRECT:/login");
    await expect(ligarBaixaVendas(false)).rejects.toThrow("REDIRECT:/login");
    await expect(sincronizarAgora()).rejects.toThrow("REDIRECT:/login");
    await expect(simularVenda()).rejects.toThrow("REDIRECT:/login");
    await expect(simularVendaAnterior()).rejects.toThrow("REDIRECT:/login");
    expect(rpc).not.toHaveBeenCalled();
    expect(mocks.processarSincronizacao).not.toHaveBeenCalled();
    expect(mocks.processarPedido).not.toHaveBeenCalled();
  });

  it.each([
    ["vendas", false, { p_vendas: false }],
    ["pausa", true, { p_pausa: true }],
    ["pausa", false, { p_pausa: false }],
  ] as const)("%s, ligar = %s: salva só essa opção", async (opcao, ligar, parametros) => {
    await expect(configurarSincronizacao(opcao, ligar)).resolves.toHaveProperty("ok");

    expect(rpc).toHaveBeenCalledExactlyOnceWith("configurar_sincronizacao", parametros);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/canais");
  });

  it("ligar a baixa passa pela escolha, sem chamar configurar_sincronizacao", async () => {
    await expect(ligarBaixaVendas(true)).resolves.toEqual({ ok: "Ligada." });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("ligar_baixa_vendas", { p_desde_agora: true });
  });

  it("ligar a baixa por configurarSincronizacao recusa, sem gravar nada", async () => {
    await expect(configurarSincronizacao("vendas", true)).resolves.toEqual({ erro: "Escolha quais vendas descontar." });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("se o banco recusa, avisa e não diz que mudou", async () => {
    rpc.mockResolvedValue({ error: { message: "conta_nao_encontrada" } });

    await expect(configurarSincronizacao("vendas", false)).resolves.toEqual({
      erro: "Não foi possível salvar. Tente de novo.",
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  describe("sincronizar agora", () => {
    it("roda só a conta de quem clicou", async () => {
      await expect(sincronizarAgora()).resolves.toEqual({ ok: "Sincronização concluída." });
      expect(mocks.processarSincronizacao).toHaveBeenCalledExactlyOnceWith({ userId: "user-1", vendaSimuladaEm: null });
    });

    it("passa só a venda anterior do próprio vendedor, e diz se ela foi descontada ou ignorada", async () => {
      cookieStore.get.mockReturnValue({ value: "user-1.1798553100000" });
      mocks.processarSincronizacao.mockResolvedValueOnce({ contas: 1, adiadas: 0, falhas: 0, vendaSimulada: "descontada" });
      await expect(sincronizarAgora()).resolves.toEqual({
        ok: "Sincronização concluída. A venda anterior foi encontrada e descontada.",
      });
      expect(mocks.processarSincronizacao).toHaveBeenCalledWith({ userId: "user-1", vendaSimuladaEm: "1798553100000" });

      cookieStore.get.mockReturnValue({ value: "user-2.1798553100000" });
      await expect(sincronizarAgora()).resolves.toEqual({ ok: "Sincronização concluída." });
      expect(mocks.processarSincronizacao).toHaveBeenLastCalledWith({ userId: "user-1", vendaSimuladaEm: null });
    });

    it("diz quando a venda anterior foi ignorada ou não foi encontrada", async () => {
      cookieStore.get.mockReturnValue({ value: "user-1.1798553100000" });
      mocks.processarSincronizacao.mockResolvedValueOnce({ contas: 1, adiadas: 0, falhas: 0, vendaSimulada: "ignorada" });
      await expect(sincronizarAgora()).resolves.toEqual({
        ok: "Sincronização concluída. A venda anterior foi encontrada e ignorada.",
      });

      mocks.processarSincronizacao.mockResolvedValueOnce({ contas: 1, adiadas: 0, falhas: 0, vendaSimulada: "ausente" });
      await expect(sincronizarAgora()).resolves.toEqual({
        ok: "Sincronização concluída. A venda anterior não foi encontrada.",
      });

      mocks.processarSincronizacao.mockResolvedValueOnce({ contas: 1, adiadas: 0, falhas: 0, vendaSimulada: "ja_descontada" });
      await expect(sincronizarAgora()).resolves.toEqual({
        ok: "Sincronização concluída. A venda anterior já tinha sido descontada.",
      });
    });

    it.each([
      ["fora do modo simulado", "", "preview"],
      ["em produção, mesmo com ML_MOCK=1", "1", "production"],
    ])("não roda %s", async (_, mock, ambiente) => {
      vi.stubEnv("ML_MOCK", mock);
      vi.stubEnv("VERCEL_ENV", ambiente);

      await expect(sincronizarAgora()).resolves.toHaveProperty("erro");
      await expect(simularVenda()).resolves.toHaveProperty("erro");
      await expect(simularVendaAnterior()).resolves.toHaveProperty("erro");
      expect(cookieStore.set).not.toHaveBeenCalled();
      expect(mocks.processarSincronizacao).not.toHaveBeenCalled();
      expect(mocks.processarPedido).not.toHaveBeenCalled();
    });

    it("avisa quando a conta falhou ou a rotina nem começou", async () => {
      const erro = { erro: "Não foi possível sincronizar. Tente de novo." };

      mocks.processarSincronizacao.mockResolvedValueOnce({ contas: 1, adiadas: 0, falhas: 1 });
      await expect(sincronizarAgora()).resolves.toEqual(erro);
      mocks.processarSincronizacao.mockRejectedValueOnce(new Error("SUPABASE_SYNC_KEY não é uma chave secreta"));
      await expect(sincronizarAgora()).resolves.toEqual(erro);
    });
  });

  describe("simular venda", () => {
    it("cada clique é um pedido novo, vendido agora, na conta de quem clicou", async () => {
      const antes = Date.now();
      await expect(simularVenda()).resolves.toEqual({ ok: "Venda simulada." });

      const [pedido, de] = mocks.processarPedido.mock.calls[0];
      expect(Number(pedido)).toBeGreaterThanOrEqual(antes);
      expect(de).toEqual({ userId: "user-1" });
      expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
    });

    it("explica quando nada mudou, em vez de dizer que vendeu", async () => {
      mocks.processarPedido.mockResolvedValue({ vendas: 0, falhas: 0 });

      await expect(simularVenda()).resolves.toEqual({
        erro: "Nada mudou. Importe os anúncios e ligue a baixa automática antes.",
      });
    });

    it("guarda a venda anterior num cookie só deste vendedor", async () => {
      const antes = Date.now();
      await expect(simularVendaAnterior()).resolves.toEqual({
        ok: "Venda anterior simulada. Ligue a baixa e toque em Sincronizar agora.",
      });

      const [nome, valor, opcoes] = cookieStore.set.mock.calls[0];
      expect(nome).toBe("pilar_venda_simulada");
      expect(valor.startsWith("user-1.")).toBe(true);
      expect(Number(valor.slice("user-1.".length))).toBeGreaterThanOrEqual(antes);
      expect(opcoes).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
    });

    it("avisa quando o pedido falhou ou a rotina nem começou", async () => {
      const erro = { erro: "Não foi possível simular a venda. Tente de novo." };

      mocks.processarPedido.mockResolvedValueOnce({ vendas: 0, falhas: 1 });
      await expect(simularVenda()).resolves.toEqual(erro);
      mocks.processarPedido.mockRejectedValueOnce(new Error("SUPABASE_SYNC_KEY não é uma chave secreta"));
      await expect(simularVenda()).resolves.toEqual(erro);
    });
  });
});
