import { fireEvent, render, screen } from "@testing-library/react";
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

function clienteComPeca(peca: Record<string, unknown> | null) {
  const pedidos = {
    eq: vi.fn(() => pedidos),
    order: vi.fn(() => pedidos),
    limit: vi.fn(() => pedidos),
    maybeSingle: vi.fn(async () => ({ data: null })),
  };
  return {
    from: vi.fn((tabela) => {
      if (tabela === "pedidos") return { select: vi.fn(() => pedidos) };
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn(async () => ({ data: peca })),
          })),
        })),
      };
    }),
  };
}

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
});
