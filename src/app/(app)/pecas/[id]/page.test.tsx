import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const createClient = vi.fn();
const notFound = vi.fn(() => {
  throw new Error("NOT_FOUND");
});
const excluirPeca = vi.fn<(id: string) => Promise<void>>(async () => undefined);

vi.mock("@/lib/supabase/server", () => ({ createClient: () => createClient() }));
vi.mock("next/navigation", () => ({ notFound: () => notFound() }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock("../actions", () => ({
  atualizarPeca: vi.fn(async () => undefined),
  excluirPeca: (id: string) => excluirPeca(id),
  venderNoEnjoei: vi.fn(async () => undefined),
}));

/** `respostas` troca o que uma consulta devolve. */
function clienteComPeca(
  peca: Record<string, unknown> | null,
  respostas: Partial<Record<"peca" | "pedidos" | "vendaMercadoLivre" | "pausas", object>> = {},
) {
  // A venda do Enjoei procura por um anúncio, e a do Mercado Livre, por uma lista deles.
  const pedidos = (resposta: object = { data: null }) => {
    const consulta = { order: vi.fn(() => consulta), limit: vi.fn(() => consulta), maybeSingle: vi.fn(async () => resposta) };
    return consulta;
  };
  const vendasMercadoLivre = vi.fn<(coluna: string, anuncios: string[]) => object>(() => pedidos(respostas.vendaMercadoLivre));
  return {
    vendasMercadoLivre,
    rpc: vi.fn(async () => respostas.pausas ?? { data: [] }),
    from: vi.fn((tabela) => {
      if (tabela === "pedidos") {
        return { select: vi.fn(() => ({ eq: vi.fn(() => pedidos(respostas.pedidos)), in: vendasMercadoLivre })) };
      }
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn(async () => respostas.peca ?? { data: peca }),
          })),
        })),
      };
    }),
  };
}

const semResposta = {
  data: null,
  error: { code: "57014", message: "canceling statement due to statement timeout" },
};

const pecaBase = {
  id: "peca-1",
  titulo: "Jaqueta jeans",
  sku: null,
  quantidade: 1,
  custo_centavos: 3590,
};

describe("Ficha da peça", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("mostra Sem anúncio quando a peça não tem anúncio vinculado", async () => {
    createClient.mockResolvedValue(clienteComPeca({ ...pecaBase, anuncios: [] }));
    const { default: PecaPage } = await import("./page");

    render(await PecaPage({ params: Promise.resolve({ id: "peca-1" }) }));

    expect(screen.getByText("Sem anúncio")).toBeInTheDocument();
  });

  it("mostra o canal e o status Ativo do anúncio vinculado", async () => {
    createClient.mockResolvedValue(
      clienteComPeca({
        ...pecaBase,
        anuncios: [
          {
            id: "anuncio-1",
            canal: "enjoei",
            url: "https://www.enjoei.com.br/p/jaqueta",
            status: "ativo",
          },
        ],
      }),
    );
    const { default: PecaPage } = await import("./page");

    render(await PecaPage({ params: Promise.resolve({ id: "peca-1" }) }));

    expect(screen.getByText("Enjoei")).toBeInTheDocument();
    expect(screen.getByText("Ativo")).toBeInTheDocument();
  });

  it("mostra Pausado no anúncio depois da venda", async () => {
    createClient.mockResolvedValue(
      clienteComPeca({
        ...pecaBase,
        quantidade: 0,
        anuncios: [
          {
            id: "anuncio-1",
            canal: "enjoei",
            url: "https://www.enjoei.com.br/p/jaqueta",
            status: "pausado",
          },
        ],
      }),
    );
    const { default: PecaPage } = await import("./page");

    render(await PecaPage({ params: Promise.resolve({ id: "peca-1" }) }));

    expect(screen.getByText("Pausado")).toBeInTheDocument();
  });

  it("oferece juntar com outra peça só quando há anúncio importado", async () => {
    const { default: PecaPage } = await import("./page");
    const anuncio = { id: "anuncio-1", canal: "enjoei", url: null, status: "ativo" };

    createClient.mockResolvedValue(clienteComPeca({ ...pecaBase, anuncios: [anuncio] }));
    const { unmount } = render(await PecaPage({ params: Promise.resolve({ id: "peca-1" }) }));
    expect(screen.queryByRole("link", { name: "É a mesma peça que…" })).not.toBeInTheDocument();
    unmount();

    createClient.mockResolvedValue(clienteComPeca({ ...pecaBase, anuncios: [{ ...anuncio, canal: "mercado_livre" }] }));
    render(await PecaPage({ params: Promise.resolve({ id: "peca-1" }) }));
    expect(screen.getByRole("link", { name: "É a mesma peça que…" })).toHaveAttribute("href", "/pecas/peca-1/juntar");
  });

  it("pede confirmação com o nome da peça antes de excluir e permite cancelar", async () => {
    createClient.mockResolvedValue(clienteComPeca({ ...pecaBase, anuncios: [] }));
    const { default: PecaPage } = await import("./page");

    render(await PecaPage({ params: Promise.resolve({ id: "peca-1" }) }));

    fireEvent.click(screen.getByRole("button", { name: "Excluir peça" }));
    expect(screen.getByRole("dialog", { name: "Excluir Jaqueta jeans?" })).toHaveTextContent(
      "Esta exclusão não tem volta",
    );
    expect(screen.getByRole("button", { name: "Cancelar" })).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(excluirPeca).not.toHaveBeenCalled();
  });

  it("só responde 404 quando a peça não existe, e avisa quando a consulta falha", async () => {
    const { default: PecaPage } = await import("./page");
    const abrir = (id: string) => PecaPage({ params: Promise.resolve({ id }) });

    createClient.mockResolvedValue(clienteComPeca(null));
    await expect(abrir("peca-1")).rejects.toThrow("NOT_FOUND");

    const idMalformado = { code: "22P02", message: 'invalid input syntax for type uuid: "abc"' };
    createClient.mockResolvedValue(clienteComPeca(null, { peca: { data: null, error: idMalformado } }));
    await expect(abrir("abc")).rejects.toThrow("NOT_FOUND");

    createClient.mockResolvedValue(clienteComPeca(null, { peca: semResposta }));
    render(await abrir("peca-1"));

    expect(screen.getByRole("alert")).toHaveTextContent("Não foi possível carregar a peça. Tente novamente.");
    expect(screen.getByRole("link", { name: "Peças" })).toHaveAttribute("href", "/pecas");
  });

  it("avisa quando a consulta da venda falha, sem pedir para registrar a venda", async () => {
    createClient.mockResolvedValue(
      clienteComPeca(
        {
          ...pecaBase,
          quantidade: 0,
          anuncios: [{ id: "anuncio-1", canal: "enjoei", url: null, status: "pausado", preco_centavos: 21000 }],
        },
        { pedidos: semResposta },
      ),
    );
    const { default: PecaPage } = await import("./page");

    render(await PecaPage({ params: Promise.resolve({ id: "peca-1" }) }));

    const venda = within(screen.getByRole("region", { name: "Venda no Enjoei" }));
    expect(venda.getByRole("alert")).toHaveTextContent("Não foi possível carregar a venda. Tente novamente.");
    expect(venda.queryByText(/Registre a venda/)).not.toBeInTheDocument();
    expect(venda.getByText("Preço anunciado").nextElementSibling).toHaveTextContent("R$ 210,00");
    expect(screen.getByRole("heading", { name: "Jaqueta jeans" })).toBeInTheDocument();
    expect(screen.getByText("Pausado")).toBeInTheDocument();
  });

  describe("última venda no Mercado Livre", () => {
    const importada = { ...pecaBase, anuncios: [{ id: "anuncio-1", canal: "mercado_livre", url: null, status: "ativo" }] };
    const venda = { quantidade: 2, vendido_em: "2026-12-29T01:30:00Z", cancelado_em: null };
    const secao = () => screen.queryByRole("region", { name: "Venda no Mercado Livre" });

    async function abrir(respostas: Parameters<typeof clienteComPeca>[1], peca: Record<string, unknown> = importada) {
      const cliente = clienteComPeca(peca, respostas);
      createClient.mockResolvedValue(cliente);
      const { default: PecaPage } = await import("./page");
      return { cliente, ...render(await PecaPage({ params: Promise.resolve({ id: "peca-1" }) })) };
    }

    it("mostra a quantidade e a data, no horário de São Paulo", async () => {
      const { cliente } = await abrir({ vendaMercadoLivre: { data: venda } });

      expect(secao()).toHaveTextContent("Última venda: 2 unidades, em 28 de dezembro de 2026.");
      expect(secao()).not.toHaveTextContent("cancelada");
      expect(cliente.vendasMercadoLivre).toHaveBeenCalledExactlyOnceWith("anuncio_id", ["anuncio-1"]);
    });

    it("diz quando a venda foi cancelada", async () => {
      await abrir({ vendaMercadoLivre: { data: { ...venda, cancelado_em: "2026-12-29T12:00:00Z" } } });

      expect(secao()).toHaveTextContent("Última venda: 2 unidades, em 28 de dezembro de 2026 (cancelada).");
    });

    it("sem venda, não ocupa espaço na ficha", async () => {
      await abrir({});

      expect(secao()).not.toBeInTheDocument();
    });

    it("se a consulta falha, avisa em vez de parecer que nunca vendeu", async () => {
      await abrir({ vendaMercadoLivre: semResposta });

      expect(within(secao()!).getByRole("alert")).toHaveTextContent("Não foi possível carregar a venda. Tente novamente.");
    });

    it("sem anúncio importado, nem consulta", async () => {
      const { cliente } = await abrir({}, { ...pecaBase, anuncios: [] });

      expect(cliente.vendasMercadoLivre).not.toHaveBeenCalled();
    });
  });
});
