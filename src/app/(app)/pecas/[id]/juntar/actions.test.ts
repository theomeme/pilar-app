import { beforeEach, describe, expect, it, vi } from "vitest";

const createClient = vi.fn();
const revalidatePath = vi.fn();
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: (rota: string) => revalidatePath(rota) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: () => createClient() }));

function cliente(user: { id: string } | null, erro?: string) {
  const rpc = vi.fn(async () => ({ data: 1, error: erro ? { message: erro } : null }));
  createClient.mockResolvedValue({ auth: { getUser: async () => ({ data: { user } }) }, rpc });
  return rpc;
}

function formulario(campos: Record<string, string> = {}) {
  const dados = new FormData();
  for (const [nome, valor] of Object.entries(campos)) dados.set(nome, valor);
  return dados;
}

describe("juntarPecas", () => {
  beforeEach(() => vi.clearAllMocks());

  it("junta e leva o vendedor para a peça que ficou", async () => {
    const rpc = cliente({ id: "ana" });
    const { juntarPecas } = await import("./actions");

    await expect(juntarPecas("sai", "fica", undefined, formulario())).rejects.toThrow("REDIRECT:/pecas/fica?juntada=1");
    expect(rpc).toHaveBeenCalledWith("juntar_pecas", { p_sai_id: "sai", p_fica_id: "fica", p_estoque: null, p_enjoei_encerrado: false });
    expect(revalidatePath).toHaveBeenCalledWith("/painel");
  });

  it("envia as respostas do vendedor", async () => {
    const rpc = cliente({ id: "ana" });
    const { juntarPecas } = await import("./actions");

    await expect(juntarPecas("sai", "fica", undefined, formulario({ estoque: "0", "enjoei-encerrado": "sim" }))).rejects.toThrow("REDIRECT");
    expect(rpc).toHaveBeenCalledWith("juntar_pecas", expect.objectContaining({ p_estoque: 0, p_enjoei_encerrado: true }));
  });

  it("não trata campo de estoque vazio como zero nem como confirmação", async () => {
    const rpc = cliente({ id: "ana" });
    const { juntarPecas } = await import("./actions");

    for (const estoque of ["", "1,5", "-1", "abc"])
      await expect(juntarPecas("sai", "fica", undefined, formulario({ estoque }))).resolves.toHaveProperty("erro");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("recarrega a tela quando a venda entrou depois que ela abriu", async () => {
    cliente({ id: "ana" }, "confirmar_estoque");
    const { juntarPecas } = await import("./actions");

    await expect(juntarPecas("sai", "fica", undefined, formulario())).resolves.toEqual({
      erro: "Uma das peças já teve venda. Informe quantas unidades você ainda tem.",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/pecas/sai/juntar");
  });

  it("exige login", async () => {
    const rpc = cliente(null);
    const { juntarPecas } = await import("./actions");

    await expect(juntarPecas("sai", "fica", undefined, formulario())).rejects.toThrow("REDIRECT:/login");
    expect(rpc).not.toHaveBeenCalled();
  });
});
