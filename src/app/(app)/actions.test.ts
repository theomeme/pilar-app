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
  const updateUser = vi.fn(async () => ({ error }));
  createClient.mockResolvedValue({ auth: { getUser: async () => ({ data: { user } }), updateUser }, rpc });
  return { rpc, updateUser };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("confirmarPausa", () => {
  it("exige login antes de chamar a função SQL", async () => {
    const { rpc } = criarCliente(null);
    const { confirmarPausa } = await import("./actions");

    await expect(confirmarPausa("a1")).rejects.toThrow("REDIRECT:/login");
    expect(rpc).not.toHaveBeenCalled();
  });

  it("confirma o anúncio e atualiza o sino em todas as telas", async () => {
    const { rpc } = criarCliente({ id: "user-1" });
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

describe("confirmarAvisoDeVenda", () => {
  function clienteComEventos(user: { id: string } | null, error: { message: string } | null = null) {
    const consulta = {
      update: vi.fn(() => consulta),
      eq: vi.fn(() => consulta),
      in: vi.fn(async () => ({ error })),
    };
    const from = vi.fn(() => consulta);
    createClient.mockResolvedValue({ auth: { getUser: async () => ({ data: { user } }) }, from });
    return { from, consulta };
  }

  it("exige login antes de mexer no aviso", async () => {
    const { from } = clienteComEventos(null);
    const { confirmarAvisoDeVenda } = await import("./actions");

    await expect(confirmarAvisoDeVenda("e1")).rejects.toThrow("REDIRECT:/login");
    expect(from).not.toHaveBeenCalled();
  });

  it("encerra só um aviso de venda pendente, do próprio vendedor, e atualiza o sino", async () => {
    const { from, consulta } = clienteComEventos({ id: "user-1" });
    const { confirmarAvisoDeVenda } = await import("./actions");

    await expect(confirmarAvisoDeVenda("e1")).resolves.toHaveProperty("ok");

    expect(from).toHaveBeenCalledExactlyOnceWith("eventos_sync");
    expect(consulta.update).toHaveBeenCalledExactlyOnceWith({ status: "ok", concluido_em: expect.any(String) });
    expect(consulta.eq.mock.calls).toEqual([["id", "e1"], ["user_id", "user-1"], ["status", "alerta_manual"]]);
    expect(consulta.in).toHaveBeenCalledWith("acao", ["venda_sem_estoque", "venda_cancelada"]);
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("na falha avisa e mantém o aviso no sino", async () => {
    clienteComEventos({ id: "user-1" }, { message: "falhou" });
    const { confirmarAvisoDeVenda } = await import("./actions");

    await expect(confirmarAvisoDeVenda("e1")).resolves.toEqual({ erro: "Não foi possível salvar. Tente de novo." });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("salvarNomeDaLoja", () => {
  async function salvar(nome: string) {
    const { salvarNomeDaLoja } = await import("./actions");
    const data = new FormData();
    data.set("nome", nome);
    return salvarNomeDaLoja(undefined, data);
  }

  it("guarda o nome sem espaços sobrando e atualiza todas as telas", async () => {
    const { updateUser } = criarCliente({ id: "user-1" });

    await expect(salvar("  Brechó   Aurora ")).resolves.toEqual({ ok: "Nome salvo." });
    expect(updateUser).toHaveBeenCalledWith({ data: { name: "Brechó Aurora" } });
    expect(revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("recusa nome longo demais e exige login", async () => {
    const { updateUser } = criarCliente({ id: "user-1" });
    await expect(salvar("a".repeat(41))).resolves.toEqual({ erro: "Use até 40 letras no nome da loja." });
    expect(updateUser).not.toHaveBeenCalled();

    const visitante = criarCliente(null);
    await expect(salvar("Brechó Aurora")).rejects.toThrow("REDIRECT:/login");
    expect(visitante.updateUser).not.toHaveBeenCalled();
  });

  it("avisa quando o Supabase não salva", async () => {
    criarCliente({ id: "user-1" }, { message: "falhou" });

    await expect(salvar("Brechó Aurora")).resolves.toEqual({
      erro: "Não foi possível salvar o nome da loja. Tente de novo.",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
