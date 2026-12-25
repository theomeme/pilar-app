import { beforeEach, describe, expect, it, vi } from "vitest";

const redirect = vi.fn((url: string) => {
  throw new Error(`REDIRECT:${url}`);
});
const revalidatePath = vi.fn();
const createClient = vi.fn();

vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url) }));
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: () => createClient() }));

function criarCliente(user: { id: string } | null, error: { message: string } | null = null) {
  const rpc = vi.fn(async () => ({ error }));
  createClient.mockResolvedValue({ auth: { getUser: async () => ({ data: { user } }) }, rpc });
  return rpc;
}

describe("confirmarPausa", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("exige login antes de chamar a função SQL", async () => {
    const rpc = criarCliente(null);
    const { confirmarPausa } = await import("./actions");

    await expect(confirmarPausa("a1")).rejects.toThrow("REDIRECT:/login");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("confirma o anúncio e atualiza o sino em todas as telas", async () => {
    const rpc = criarCliente({ id: "user-1" });
    const { confirmarPausa } = await import("./actions");

    await expect(confirmarPausa("a1")).resolves.toEqual({ ok: "Anúncio marcado como pausado." });
    expect(rpc).toHaveBeenCalledWith("confirmar_pausa_manual", { p_anuncio_id: "a1" });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("na falha devolve mensagem curta e mantém a pendência", async () => {
    criarCliente({ id: "user-1" }, { message: "anuncio_indisponivel" });
    const { confirmarPausa } = await import("./actions");

    await expect(confirmarPausa("a1")).resolves.toEqual({
      erro: "Não foi possível confirmar a pausa. Tente de novo.",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
