import { render, screen } from "@testing-library/react";
import { randomBytes } from "node:crypto";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cifrar } from "@/lib/mercado-livre/cripto";

const createClient = vi.fn();

vi.mock("@/lib/supabase/server", () => ({ createClient: () => createClient() }));
vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => (
    <a href={href} className={className} data-next-link="">
      {children}
    </a>
  ),
}));
vi.mock("../painel/actions", () => ({
  desconectarMercadoLivre: vi.fn(async () => ({ ok: "Mercado Livre desconectado." })),
  importarAnuncios: vi.fn(async () => ({ ok: "2 anúncios entraram e 0 foram atualizados." })),
}));

function clienteCanais(
  conta: Record<string, unknown> | null,
  anunciosMl: Record<string, unknown>[] = [],
  anunciosEnjoei: Record<string, unknown>[] = [],
) {
  return {
    from: vi.fn((tabela: string) => {
      if (tabela === "contas_canal") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn(async () => ({ data: conta })),
            })),
          })),
        };
      }
      return {
        select: vi.fn(() => ({
          eq: vi.fn(async (_coluna: string, canal: string) => ({
            data: canal === "mercado_livre" ? anunciosMl : anunciosEnjoei,
          })),
        })),
      };
    }),
  };
}

async function renderCanais() {
  const { default: CanaisPage } = await import("./page");
  render(await CanaisPage({ searchParams: Promise.resolve({}) }));
}

describe("Canais", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.ML_TOKEN_KEY = randomBytes(32).toString("base64");
  });

  it("sem conta mostra o botão de conectar o Mercado Livre", async () => {
    createClient.mockResolvedValue(clienteCanais(null));
    await renderCanais();

    const conectar = screen.getByRole("link", { name: "Conectar Mercado Livre" });
    expect(conectar).toHaveAttribute("href", "/api/integracoes/mercadolivre/conectar");
    expect(screen.getByText("O Pilar ainda não se conecta à Amazon.")).toBeInTheDocument();
  });

  it("com conta mostra importar, desconectar e as contagens, sem tokens no HTML", async () => {
    const acesso = "token-acesso-secreto-html";
    const refresh = "token-refresh-secreto-html";
    createClient.mockResolvedValue(
      clienteCanais(
        {
          id: "conta-1",
          apelido: "LOJA_TESTE",
          access_token_cifrado: cifrar(acesso),
          refresh_token_cifrado: cifrar(refresh),
        },
        [
          { id: "a1", produto_id: "p1", status: "ativo", atualizado_em: "2026-12-23T10:32:00.000Z" },
          { id: "a2", produto_id: "p2", status: "pausado", atualizado_em: "2026-12-22T10:32:00.000Z" },
        ],
        [{ id: "e1" }],
      ),
    );
    await renderCanais();

    expect(screen.getByText("LOJA_TESTE · Conta principal")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Importar anúncios" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desconectar conta" })).toBeInTheDocument();
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText("1 anúncio vinculado")).toBeInTheDocument();
    const html = document.body.innerHTML;
    expect(html).not.toContain(acesso);
    expect(html).not.toContain(refresh);
  });
});
