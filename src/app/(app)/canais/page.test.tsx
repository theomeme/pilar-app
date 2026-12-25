import { render, screen, within } from "@testing-library/react";
import { randomBytes } from "node:crypto";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cifrar } from "@/lib/mercado-livre/cripto";

const createClient = vi.fn();

vi.mock("@/lib/supabase/server", () => ({ createClient: () => createClient() }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock("../painel/actions", () => ({
  desconectarMercadoLivre: vi.fn(async () => undefined),
  importarAnuncios: vi.fn(async () => undefined),
}));

/** `respostas` troca o que uma consulta devolve. Sem ela, a conta está conectada e nada falha. */
function clienteCanais(respostas: Partial<Record<"conta" | "enjoei", object>> = {}) {
  const conta = respostas.conta ?? {
    data: {
      id: "conta-1",
      apelido: "LOJA_TESTE",
      access_token_cifrado: cifrar("acesso"),
      refresh_token_cifrado: cifrar("refresh"),
    },
    error: null,
  };
  const atualizacao = {
    order: vi.fn(() => atualizacao),
    limit: vi.fn(() => atualizacao),
    maybeSingle: vi.fn(async () => ({ data: { atualizado_em: "2026-12-20T12:00:00Z" }, error: null })),
  };
  return {
    from: vi.fn((tabela: string) => ({
      select: vi.fn((_: string, opcoes?: { head: boolean }) => ({
        eq: vi.fn((coluna: string) => {
          if (tabela === "contas_canal") return { maybeSingle: vi.fn(async () => conta) };
          if (tabela === "produtos") return Promise.resolve({ count: 5, error: null });
          if (coluna === "canal") {
            return { not: vi.fn(async () => respostas.enjoei ?? { count: 3, error: null }) };
          }
          return opcoes?.head ? { eq: vi.fn(async () => ({ count: 4, error: null })) } : atualizacao;
        }),
      })),
    })),
  };
}

async function renderCanais() {
  const { default: CanaisPage } = await import("./page");
  return render(await CanaisPage({ searchParams: Promise.resolve({}) }));
}

function canal(nome: string) {
  return within(screen.getByRole("region", { name: nome }));
}

describe("Canais de venda", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.ML_TOKEN_KEY = randomBytes(32).toString("base64");
  });

  it("só diz Desconectado e oferece conectar quando a consulta da conta respondeu", async () => {
    createClient.mockResolvedValue(clienteCanais({ conta: { data: null, error: null } }));
    const { unmount } = await renderCanais();
    expect(canal("Mercado Livre").getByText("Desconectado")).toBeInTheDocument();
    expect(canal("Mercado Livre").getByRole("link", { name: "Conectar Mercado Livre" })).toBeInTheDocument();
    unmount();

    createClient.mockResolvedValue(
      clienteCanais({
        conta: {
          data: null,
          error: { code: "57014", message: "canceling statement due to statement timeout" },
        },
      }),
    );
    await renderCanais();

    expect(canal("Mercado Livre").getByRole("alert")).toHaveTextContent(
      "Não foi possível carregar a conta. Tente novamente.",
    );
    expect(canal("Mercado Livre").queryByText(/conect/i)).not.toBeInTheDocument();
    expect(canal("Mercado Livre").queryByRole("button")).not.toBeInTheDocument();
    expect(canal("Enjoei").getByText("3 anúncios vinculados")).toBeInTheDocument();
  });

  // A contagem vai por HEAD. Sem corpo na resposta, o 404 chega com `error` null.
  it.each([
    ["500", { count: null, error: { message: "" } }],
    ["404", { count: null, error: null }],
  ])("só mostra 0 anúncios do Enjoei quando a contagem respondeu, e avisa no %s", async (_, enjoei) => {
    createClient.mockResolvedValue(clienteCanais({ enjoei: { count: 0, error: null } }));
    const { unmount } = await renderCanais();
    expect(canal("Enjoei").getByText("0 anúncios vinculados")).toBeInTheDocument();
    unmount();

    createClient.mockResolvedValue(clienteCanais({ enjoei }));
    await renderCanais();

    expect(canal("Enjoei").getByRole("alert")).toHaveTextContent(
      "Não foi possível carregar os anúncios. Tente novamente.",
    );
    expect(canal("Enjoei").queryByText(/vinculado/)).not.toBeInTheDocument();
    expect(canal("Mercado Livre").getByText("Conectado")).toBeInTheDocument();
    expect(canal("Mercado Livre").getByText("LOJA_TESTE · Conta principal")).toBeInTheDocument();
    expect(canal("Mercado Livre").getByRole("button", { name: "Importar anúncios" })).toBeInTheDocument();
    expect(canal("Mercado Livre").getByText("4")).toBeInTheDocument();
  });
});
