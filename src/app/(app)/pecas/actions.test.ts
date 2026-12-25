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
    const anuncios = criarCliente(null).client.from();
    anuncios.then = (resolve: (valor: unknown) => unknown) =>
      Promise.resolve({ data: null, error: { message: "falha" } }).then(resolve);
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

const LINK = "https://www.enjoei.com.br/p/jaqueta";
const LINK_NOVO = "https://www.enjoei.com.br/p/jaqueta-nova";

type Linha = Record<string, unknown>;
type Operacao = "select" | "insert" | "update" | "delete";
type Falha = (tabela: string, operacao: Operacao) => boolean;

/**
 * Supabase em memória, com a peça `peca-1` do vendedor `user-1`. `falha` diz quais consultas o banco
 * recusa. Como no cliente de verdade, a recusa vem em `error`, e `maybeSingle` não aceita duas linhas.
 */
function bancoEmMemoria(anuncios: Linha[], falha: Falha = () => false) {
  const tabelas: Record<string, Linha[]> = {
    produtos: [{ id: "peca-1", user_id: "user-1", atualizado_em: "2026-12-24T10:00:00+00:00" }],
    anuncios: anuncios.map((anuncio) => ({ ...anuncio })),
  };

  function from(tabela: string) {
    const filtros: EqCall[] = [];
    let operacao: Operacao = "select";
    let dados: Linha = {};

    function preparar(nova: Operacao) {
      return (valores: Linha = {}) => {
        operacao = nova;
        dados = valores;
        return consulta;
      };
    }

    async function executar() {
      if (falha(tabela, operacao)) {
        return { data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } };
      }
      if (operacao === "insert") {
        const nova = { id: `${tabela}-${tabelas[tabela].length + 1}`, ...dados };
        tabelas[tabela].push(nova);
        return { data: [nova], error: null };
      }
      const linhas = tabelas[tabela].filter((linha) => filtros.every(([coluna, valor]) => linha[coluna] === valor));
      if (operacao === "update") linhas.forEach((linha) => Object.assign(linha, dados));
      if (operacao === "delete") tabelas[tabela] = tabelas[tabela].filter((linha) => !linhas.includes(linha));
      return { data: linhas, error: null };
    }

    async function umaLinha() {
      const { data, error } = await executar();
      if (data && data.length > 1) return { data: null, error: { code: "PGRST116", message: "multiple rows returned" } };
      return { data: data?.[0] ?? null, error };
    }

    const consulta: Record<string, unknown> = {
      select: () => consulta,
      insert: preparar("insert"),
      update: preparar("update"),
      delete: preparar("delete"),
      eq: (coluna: string, valor: unknown) => {
        filtros.push([coluna, valor]);
        return consulta;
      },
      maybeSingle: umaLinha,
      single: umaLinha,
      then: (resolve: (valor: unknown) => unknown) => executar().then(resolve),
    };
    return consulta;
  }

  return {
    get anuncios() {
      return tabelas.anuncios;
    },
    client: { auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) }, from },
  };
}

function anuncio(id: string, dados: Linha = {}): Linha {
  return { id, user_id: "user-1", produto_id: "peca-1", canal: "enjoei", url: LINK, ...dados };
}

describe("link do Enjoei e falhas do banco", () => {
  const linkNaoSalvo = { erro: "As alterações foram salvas, mas o link do Enjoei não." };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  async function salvarFicha(banco: ReturnType<typeof bancoEmMemoria>, link: string) {
    createClient.mockResolvedValue(banco.client);
    const { atualizarPeca } = await import("./actions");
    const data = pecaForm();
    data.set("enjoei", link);
    return atualizarPeca("peca-1", "2026-12-24T10:00:00+00:00", undefined, data);
  }

  it.each([
    ["trocar", LINK_NOVO],
    ["limpar", ""],
  ])("ao %s o link, avisa se a busca pelo anúncio atual falha e não mexe nos anúncios", async (_acao, link) => {
    let consultas = 0;
    const banco = bancoEmMemoria([anuncio("a1")], (tabela) => tabela === "anuncios" && ++consultas === 1);

    await expect(salvarFicha(banco, link)).resolves.toEqual(linkNaoSalvo);

    expect(banco.anuncios).toEqual([anuncio("a1")]);
    // A peça foi salva: sem isto, o formulário volta a mostrar os dados antigos.
    expect(revalidatePath).toHaveBeenCalledWith("/pecas/peca-1");
  });

  it("ao limpar o link, avisa se a exclusão do anúncio falha", async () => {
    const banco = bancoEmMemoria([anuncio("a1")], (_tabela, operacao) => operacao === "delete");

    await expect(salvarFicha(banco, "")).resolves.toEqual(linkNaoSalvo);
    expect(banco.anuncios).toEqual([anuncio("a1")]);
  });

  it("cria o anúncio quando a peça ainda não tem um do Enjoei", async () => {
    const importado = anuncio("a1", { canal: "mercado_livre", url: null });
    const banco = bancoEmMemoria([importado]);

    await expect(salvarFicha(banco, LINK)).resolves.toEqual({ ok: "Alterações salvas." });

    expect(banco.anuncios).toEqual([importado, anuncio(expect.any(String))]);
  });

  it("avisa se a criação do anúncio falha", async () => {
    const banco = bancoEmMemoria([], (_tabela, operacao) => operacao === "insert");

    await expect(salvarFicha(banco, LINK)).resolves.toEqual(linkNaoSalvo);
  });

  describe("peça que já tem dois anúncios do Enjoei", () => {
    const deFora = [
      anuncio("mercado-livre", { canal: "mercado_livre" }),
      anuncio("outra-peca", { produto_id: "peca-2" }),
      anuncio("outro-vendedor", { user_id: "user-2" }),
    ];

    it("salva o link nos dois e não cria um terceiro", async () => {
      const banco = bancoEmMemoria([...deFora, anuncio("a1"), anuncio("a2")]);

      await expect(salvarFicha(banco, LINK_NOVO)).resolves.toEqual({ ok: "Alterações salvas." });

      const comLinkNovo = { url: LINK_NOVO, atualizado_em: expect.any(String) };
      expect(banco.anuncios).toEqual([...deFora, anuncio("a1", comLinkNovo), anuncio("a2", comLinkNovo)]);
    });

    it("limpa o link apagando os dois, e só eles", async () => {
      const banco = bancoEmMemoria([...deFora, anuncio("a1"), anuncio("a2")]);

      await expect(salvarFicha(banco, "")).resolves.toEqual({ ok: "Alterações salvas." });

      expect(banco.anuncios).toEqual(deFora);
    });
  });

  it("criarPeca sem link não acusa falha no link do Enjoei", async () => {
    const banco = bancoEmMemoria([], (tabela) => tabela === "anuncios");
    createClient.mockResolvedValue(banco.client);
    const { criarPeca } = await import("./actions");

    await expect(criarPeca(undefined, pecaForm())).rejects.toThrow("REDIRECT:/pecas");
  });

  it("criarPeca avisa se só o link do Enjoei falha", async () => {
    const banco = bancoEmMemoria([], (tabela) => tabela === "anuncios");
    createClient.mockResolvedValue(banco.client);
    const { criarPeca } = await import("./actions");
    const data = pecaForm();
    data.set("enjoei", LINK);

    await expect(criarPeca(undefined, data)).resolves.toEqual({ erro: "A peça foi salva, mas o link do Enjoei não." });
  });

  it("excluirPeca devolve o erro e fica na ficha se a exclusão falha", async () => {
    const banco = bancoEmMemoria([], (_tabela, operacao) => operacao === "delete");
    createClient.mockResolvedValue(banco.client);
    const { excluirPeca } = await import("./actions");

    await expect(excluirPeca("peca-1")).resolves.toEqual({ erro: "Não foi possível excluir a peça." });
    expect(redirect).not.toHaveBeenCalled();
  });
});
