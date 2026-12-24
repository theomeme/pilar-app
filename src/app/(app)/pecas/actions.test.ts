import { beforeEach, describe, expect, it, vi } from "vitest";

const redirect = vi.fn((url: string) => {
  throw new Error(`REDIRECT:${url}`);
});
const revalidatePath = vi.fn();
const createClient = vi.fn();

vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url) }));
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: () => createClient() }));

type EqCall = [string, unknown];

function criarCliente(user: { id: string } | null) {
  const eqs: EqCall[] = [];
  const rpc = vi.fn(async () => ({ data: 0, error: null }));

  const builder: Record<string, unknown> = {};
  const encadear = () => builder;
  builder.select = vi.fn(encadear);
  builder.update = vi.fn(encadear);
  builder.delete = vi.fn(encadear);
  builder.insert = vi.fn(encadear);
  builder.eq = vi.fn((coluna: string, valor: unknown) => {
    eqs.push([coluna, valor]);
    return builder;
  });
  builder.maybeSingle = vi.fn(async () => ({ data: null }));
  builder.single = vi.fn(async () => ({ data: { id: "peca-1" }, error: null }));
  builder.then = (resolve: (valor: { data: { id: string }[]; error: null }) => unknown) =>
    Promise.resolve({ data: [{ id: "peca-1" }], error: null }).then(resolve);

  return {
    eqs,
    rpc,
    client: {
      auth: { getUser: vi.fn(async () => ({ data: { user } })) },
      from: vi.fn(() => builder),
      rpc,
    },
  };
}

function pecaForm() {
  const data = new FormData();
  data.set("titulo", "Jaqueta");
  data.set("quantidade", "1");
  data.set("custo", "35,90");
  return data;
}

describe("Server Actions de peças", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("atualizarPeca filtra pelo user_id do vendedor autenticado", async () => {
    const { client, eqs } = criarCliente({ id: "user-1" });
    createClient.mockResolvedValue(client);
    const { atualizarPeca } = await import("./actions");

    await expect(atualizarPeca("peca-1", "2026-12-24T10:00:00+00:00", undefined, pecaForm())).resolves.toEqual({
      ok: "Alterações salvas.",
    });
    expect(eqs).toContainEqual(["id", "peca-1"]);
    expect(eqs).toContainEqual(["user_id", "user-1"]);
  });

  it("atualizarPeca atualiza a ficha mesmo quando só o link do Enjoei falha", async () => {
    const { client } = criarCliente({ id: "user-1" });
    const produtos = client.from();
    const anuncios = { ...produtos, insert: vi.fn(async () => ({ error: { message: "falha" } })) };
    client.from.mockImplementation((tabela?: string) => (tabela === "anuncios" ? anuncios : produtos));
    createClient.mockResolvedValue(client);
    const { atualizarPeca } = await import("./actions");
    const data = pecaForm();
    data.set("enjoei", "https://www.enjoei.com.br/p/jaqueta");

    await expect(atualizarPeca("peca-1", "2026-12-24T10:00:00+00:00", undefined, data)).resolves.toEqual({
      erro: "As alterações foram salvas, mas o link do Enjoei não.",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/pecas/peca-1");
  });

  it("excluirPeca exige login e filtra pelo user_id", async () => {
    const semSessao = criarCliente(null);
    createClient.mockResolvedValue(semSessao.client);
    const { excluirPeca } = await import("./actions");

    await expect(excluirPeca("peca-1")).rejects.toThrow("REDIRECT:/login");
    expect(semSessao.client.from).not.toHaveBeenCalled();

    const comSessao = criarCliente({ id: "user-1" });
    createClient.mockResolvedValue(comSessao.client);
    await expect(excluirPeca("peca-1")).rejects.toThrow("REDIRECT:/pecas");
    expect(comSessao.eqs).toContainEqual(["id", "peca-1"]);
    expect(comSessao.eqs).toContainEqual(["user_id", "user-1"]);
  });

  it("venderNoEnjoei exige login antes de chamar a função SQL", async () => {
    const semSessao = criarCliente(null);
    createClient.mockResolvedValue(semSessao.client);
    const { venderNoEnjoei } = await import("./actions");
    const data = new FormData();
    data.set("preco", "89,90");

    await expect(venderNoEnjoei("peca-1", undefined, data)).rejects.toThrow("REDIRECT:/login");
    expect(semSessao.rpc).not.toHaveBeenCalled();
  });

  it("criarPeca recusa link HTTP ou domínio falso do Enjoei", async () => {
    const { client } = criarCliente({ id: "user-1" });
    createClient.mockResolvedValue(client);
    const { criarPeca } = await import("./actions");

    const http = pecaForm();
    http.set("enjoei", "http://www.enjoei.com.br/p/peca");
    await expect(criarPeca(undefined, http)).resolves.toEqual({
      erro: "O link precisa ser HTTPS de enjoei.com.br.",
    });

    const falso = pecaForm();
    falso.set("enjoei", "https://malicioso-enjoei.com.br/p/peca");
    await expect(criarPeca(undefined, falso)).resolves.toEqual({
      erro: "O link precisa ser HTTPS de enjoei.com.br.",
    });
    expect(client.from).not.toHaveBeenCalled();
  });
});
