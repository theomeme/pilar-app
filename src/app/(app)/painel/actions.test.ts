import { beforeEach, describe, expect, it, vi } from "vitest";

const redirect = vi.fn((url: string) => {
  throw new Error(`REDIRECT:${url}`);
});
const revalidatePath = vi.fn();
const createClient = vi.fn();
const importarAnunciosMercadoLivre = vi.fn();

vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url) }));
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: () => createClient() }));
vi.mock("@/lib/mercado-livre/importacao", () => ({
  importarAnunciosMercadoLivre: (...args: unknown[]) => importarAnunciosMercadoLivre(...args),
}));

function criarCliente(user: { id: string } | null) {
  const eqs: [string, unknown][] = [];
  const builder: Record<string, unknown> = {};
  const encadear = () => builder;
  builder.delete = vi.fn(encadear);
  builder.eq = vi.fn((coluna: string, valor: unknown) => {
    eqs.push([coluna, valor]);
    return builder;
  });
  builder.then = (resolve: (valor: { error: null }) => unknown) =>
    Promise.resolve({ error: null }).then(resolve);

  return {
    eqs,
    client: {
      auth: { getUser: vi.fn(async () => ({ data: { user } })) },
      from: vi.fn(() => builder),
    },
  };
}

describe("desconectar Mercado Livre", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("exige login antes de apagar a conta", async () => {
    const { client } = criarCliente(null);
    createClient.mockResolvedValue(client);
    const { desconectarMercadoLivre } = await import("./actions");

    await expect(desconectarMercadoLivre()).rejects.toThrow("REDIRECT:/login");
    expect(client.from).not.toHaveBeenCalled();
  });

  it("apaga só a conta do vendedor e não devolve token", async () => {
    const { client, eqs } = criarCliente({ id: "user-1" });
    createClient.mockResolvedValue(client);
    const { desconectarMercadoLivre } = await import("./actions");

    const resultado = await desconectarMercadoLivre();

    expect(resultado).toEqual({ ok: "Mercado Livre desconectado." });
    expect(JSON.stringify(resultado)).not.toMatch(/token/i);
    expect(client.from).toHaveBeenCalledWith("contas_canal");
    expect(eqs).toContainEqual(["user_id", "user-1"]);
    expect(eqs).toContainEqual(["canal", "mercado_livre"]);
    expect(revalidatePath).toHaveBeenCalledWith("/painel");
  });
});

describe("importar anúncios do Mercado Livre", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("exige login antes de importar", async () => {
    const { client } = criarCliente(null);
    createClient.mockResolvedValue(client);
    const { importarAnuncios } = await import("./actions");

    await expect(importarAnuncios()).rejects.toThrow("REDIRECT:/login");
    expect(importarAnunciosMercadoLivre).not.toHaveBeenCalled();
  });

  it("devolve a contagem e não inclui token", async () => {
    const { client } = criarCliente({ id: "user-1" });
    createClient.mockResolvedValue(client);
    importarAnunciosMercadoLivre.mockResolvedValue({
      ok: true,
      mensagem: "2 anúncios entraram e 0 foram atualizados.",
      entraram: 2,
      atualizados: 0,
    });
    const { importarAnuncios } = await import("./actions");

    const resultado = await importarAnuncios();

    expect(resultado).toEqual({ ok: "2 anúncios entraram e 0 foram atualizados." });
    expect(JSON.stringify(resultado)).not.toMatch(/token/i);
    expect(revalidatePath).toHaveBeenCalledWith("/painel");
    expect(revalidatePath).toHaveBeenCalledWith("/pecas");
  });

  it("na falha devolve mensagem curta em português", async () => {
    const { client } = criarCliente({ id: "user-1" });
    createClient.mockResolvedValue(client);
    importarAnunciosMercadoLivre.mockResolvedValue({
      ok: false,
      erro: "Não foi possível importar os anúncios. Tente de novo.",
    });
    const { importarAnuncios } = await import("./actions");

    await expect(importarAnuncios()).resolves.toEqual({
      erro: "Não foi possível importar os anúncios. Tente de novo.",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
