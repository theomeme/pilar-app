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

/** `falhas` troca a resposta de uma consulta pela que o cliente do Supabase devolve no erro. */
function clienteComPeca(
  peca: Record<string, unknown> | null,
  falhas: Partial<Record<"peca" | "pedidos", object>> = {},
) {
  const pedidos = {
    eq: vi.fn(() => pedidos),
    order: vi.fn(() => pedidos),
    limit: vi.fn(() => pedidos),
    maybeSingle: vi.fn(async () => falhas.pedidos ?? { data: null }),
  };
  return {
    from: vi.fn((tabela) => {
      if (tabela === "pedidos") return { select: vi.fn(() => pedidos) };
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn(async () => falhas.peca ?? { data: peca }),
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
});
