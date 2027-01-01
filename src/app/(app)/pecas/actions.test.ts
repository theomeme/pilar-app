import { beforeEach, describe, expect, it, vi } from "vitest";

const redirect = vi.fn((url: string) => {
  throw new Error(`REDIRECT:${url}`);
});
const revalidatePath = vi.fn();
const createClient = vi.fn();

vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url) }));
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: () => createClient() }));

const LINK = "https://www.enjoei.com.br/p/jaqueta";
const VERSAO = "2026-12-24T10:00:00.123456+00:00";

/** `erro` é o que o banco responde na exclusão e nas funções SQL. */
function entrar(user: { id: string } | null, erro: { message: string } | null = null) {
  const eqs: [string, unknown][] = [];
  const consulta = {
    delete: () => consulta,
    eq: (coluna: string, valor: unknown) => {
      eqs.push([coluna, valor]);
      return consulta;
    },
    then: (seguir: (resposta: unknown) => unknown) => Promise.resolve({ error: erro }).then(seguir),
  };
  const from = vi.fn(() => consulta);
  const rpc = vi.fn(async () => ({ data: erro ? null : 0, error: erro }));
  createClient.mockResolvedValue({ auth: { getUser: async () => ({ data: { user } }) }, from, rpc });
  return { eqs, from, rpc };
}

function formulario(campos: Record<string, string> = {}) {
  const data = new FormData();
  for (const [campo, valor] of Object.entries({ titulo: "Jaqueta", quantidade: "1", custo: "35,90", ...campos })) {
    data.set(campo, valor);
  }
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("salvar a peça", () => {
  it("manda a peça, a versão, o link e o preço do Enjoei numa chamada só", async () => {
    const { from, rpc } = entrar({ id: "user-1" });
    const { atualizarPeca } = await import("./actions");
    const data = formulario({ sku: "JAQ-1", enjoei: LINK, preco_enjoei: "R$ 89,90" });

    await expect(atualizarPeca("peca-1", VERSAO, undefined, data)).resolves.toEqual({ ok: "Alterações salvas." });

    expect(rpc).toHaveBeenCalledExactlyOnceWith("salvar_peca", {
      p_id: "peca-1",
      p_versao: VERSAO,
      p_titulo: "Jaqueta",
      p_sku: "JAQ-1",
      p_quantidade: 1,
      p_custo_centavos: 3590,
      p_enjoei_url: LINK,
      p_enjoei_preco_centavos: 8990,
    });
    expect(from).not.toHaveBeenCalled();
    expect(revalidatePath).toHaveBeenCalledWith("/pecas/peca-1");
  });

  it("criarPeca cadastra sem link nem preço e volta para a lista", async () => {
    const { rpc } = entrar({ id: "user-1" });
    const { criarPeca } = await import("./actions");

    await expect(criarPeca(undefined, formulario())).rejects.toThrow("REDIRECT:/pecas");

    expect(rpc).toHaveBeenCalledExactlyOnceWith("salvar_peca", expect.objectContaining({
      p_id: null, p_versao: null, p_enjoei_url: null, p_enjoei_preco_centavos: null,
    }));
  });

  it("se a peça mudou depois que a ficha abriu, avisa e mostra os dados atuais", async () => {
    entrar({ id: "user-1" }, { message: "peca_mudou" });
    const { atualizarPeca } = await import("./actions");

    await expect(atualizarPeca("peca-1", VERSAO, undefined, formulario())).resolves.toEqual({
      erro: "Esta peça mudou depois que você abriu a página. Veja os dados atuais e refaça sua alteração.",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/pecas/peca-1");
  });

  it("se o banco falha, diz que nada foi salvo", async () => {
    entrar({ id: "user-1" }, { message: "canceling statement due to statement timeout" });
    const { atualizarPeca, criarPeca } = await import("./actions");

    await expect(atualizarPeca("peca-1", VERSAO, undefined, formulario())).resolves.toEqual({
      erro: "Não foi possível salvar as alterações.",
    });
    await expect(criarPeca(undefined, formulario())).resolves.toEqual({ erro: "Não foi possível salvar a peça." });
    expect(revalidatePath).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
  });

  it.each([
    ["link HTTP", { enjoei: "http://www.enjoei.com.br/p/peca" }, "O link precisa ser HTTPS de enjoei.com.br."],
    ["domínio falso", { enjoei: "https://malicioso-enjoei.com.br/p/peca" }, "O link precisa ser HTTPS de enjoei.com.br."],
    ["preço sem link", { preco_enjoei: "89,90" }, "Cole o link do anúncio do Enjoei para salvar o preço."],
    ["preço que não é número", { enjoei: LINK, preco_enjoei: "caro" }, "Preço inválido. Use por exemplo 89,90."],
  ])("recusa %s antes de ir ao banco", async (_, campos, erro) => {
    const { rpc } = entrar({ id: "user-1" });
    const { criarPeca } = await import("./actions");

    await expect(criarPeca(undefined, formulario(campos))).resolves.toEqual({ erro });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("login nas ações de peça", () => {
  it("salvar, vender e excluir exigem login antes de ir ao banco", async () => {
    const { from, rpc } = entrar(null);
    const { atualizarPeca, criarPeca, excluirPeca, venderNoEnjoei } = await import("./actions");

    await expect(criarPeca(undefined, formulario())).rejects.toThrow("REDIRECT:/login");
    await expect(atualizarPeca("peca-1", VERSAO, undefined, formulario())).rejects.toThrow("REDIRECT:/login");
    await expect(venderNoEnjoei("peca-1", undefined, formulario({ preco: "89,90" }))).rejects.toThrow("REDIRECT:/login");
    await expect(excluirPeca("peca-1")).rejects.toThrow("REDIRECT:/login");

    expect(rpc).not.toHaveBeenCalled();
    expect(from).not.toHaveBeenCalled();
  });
});

describe("excluirPeca", () => {
  it("filtra pelo user_id do vendedor", async () => {
    const { eqs } = entrar({ id: "user-1" });
    const { excluirPeca } = await import("./actions");

    await expect(excluirPeca("peca-1")).rejects.toThrow("REDIRECT:/pecas");
    expect(eqs).toEqual([["id", "peca-1"], ["user_id", "user-1"]]);
  });

  it("devolve o erro e fica na ficha se a exclusão falha", async () => {
    entrar({ id: "user-1" }, { message: "falha" });
    const { excluirPeca } = await import("./actions");

    await expect(excluirPeca("peca-1")).resolves.toEqual({ erro: "Não foi possível excluir a peça." });
    expect(redirect).not.toHaveBeenCalled();
  });
});
