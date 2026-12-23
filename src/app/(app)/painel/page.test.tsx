import { render, screen } from "@testing-library/react";
import { randomBytes } from "node:crypto";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reais } from "@/lib/dinheiro";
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
vi.mock("./actions", () => ({
  desconectarMercadoLivre: vi.fn(async () => ({ ok: "Mercado Livre desconectado." })),
  importarAnuncios: vi.fn(async () => ({ ok: "2 anúncios entraram e 0 foram atualizados." })),
}));
vi.mock("next/image", () => ({
  default: ({ alt }: { alt: string }) => <span>{alt}</span>,
}));

function clientePainel(
  pecas: number | null,
  conta: Record<string, unknown> | null = null,
  estoque?: { pecas: number; valor_centavos: number; pecas_sem_preco: number },
  catalogo: Record<string, unknown>[] = [],
) {
  return {
    from: vi.fn((tabela: string) => {
      if (tabela === "valor_estoque") {
        return {
          select: vi.fn(() => ({
            maybeSingle: vi.fn(async () => ({
              data:
                estoque ??
                (pecas === null
                  ? null
                  : { pecas, valor_centavos: pecas * 3590, pecas_sem_preco: 0 }),
            })),
          })),
        };
      }
      if (tabela === "produtos") {
        return {
          select: vi.fn(() => ({
            order: vi.fn(async () => ({ data: catalogo })),
          })),
        };
      }
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn(async () => ({ data: conta })),
          })),
        })),
      };
    }),
  };
}

async function renderPainel(ml?: string) {
  const { default: PainelPage } = await import("./page");
  render(await PainelPage({ searchParams: Promise.resolve(ml ? { ml } : {}) }));
}

describe("Painel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.ML_TOKEN_KEY = randomBytes(32).toString("base64");
  });

  it("mostra 0 em estoque quando o vendedor ainda não tem estoque", async () => {
    createClient.mockResolvedValue(clientePainel(null));
    await renderPainel();

    expect(screen.getByText("Em estoque")).toBeInTheDocument();
    expect(screen.getByText("Valor do estoque")).toBeInTheDocument();
    expect(screen.getByText("Soma dos preços de venda")).toBeInTheDocument();
  });

  it("mostra 1 em estoque", async () => {
    createClient.mockResolvedValue(clientePainel(1));
    await renderPainel();

    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText("Em estoque")).toBeInTheDocument();
  });

  it("mostra o total com várias peças", async () => {
    createClient.mockResolvedValue(clientePainel(2));
    await renderPainel();

    expect(screen.getByText("2")).toBeInTheDocument();
  });

  it("peça com 10 unidades e anúncio a R$ 100 soma R$ 1.000", async () => {
    createClient.mockResolvedValue(
      clientePainel(10, null, { pecas: 10, valor_centavos: 10 * 10000, pecas_sem_preco: 0 }),
    );
    await renderPainel();

    expect(screen.getByText("Valor do estoque")).toBeInTheDocument();
    expect(
      screen.getByText((_, elemento) => elemento?.textContent === reais(100000)),
    ).toBeInTheDocument();
    expect(screen.getByText("10")).toBeInTheDocument();
  });

  it("diz quantas peças sem preço de venda ficaram de fora do total", async () => {
    createClient.mockResolvedValue(
      clientePainel(2, null, { pecas: 2, valor_centavos: 10000, pecas_sem_preco: 1 }),
    );
    await renderPainel();

    expect(screen.getByText("1 peça ficou de fora do total.")).toBeInTheDocument();
    expect(screen.getByText("Sem preço")).toBeInTheDocument();
  });

  it("sem conta mostra o botão de conectar o Mercado Livre", async () => {
    createClient.mockResolvedValue(clientePainel(0));
    await renderPainel();

    const conectar = screen.getByRole("link", { name: "Conectar Mercado Livre" });
    expect(conectar.tagName).toBe("A");
    expect(conectar).toHaveAttribute("href", "/api/integracoes/mercadolivre/conectar");
    expect(conectar).not.toHaveAttribute("data-next-link");
    expect(screen.getByRole("link", { name: /Gerenciar/ })).toHaveAttribute("href", "/canais");
    expect(screen.queryByRole("button", { name: "Importar anúncios" })).not.toBeInTheDocument();
  });

  it("o botão de conectar é uma âncora comum, não um Link do Next.js", async () => {
    createClient.mockResolvedValue(clientePainel(0));
    await renderPainel();

    const conectar = screen.getByRole("link", { name: "Conectar Mercado Livre" });
    expect(conectar).toBeInstanceOf(HTMLAnchorElement);
    expect(conectar).not.toHaveAttribute("data-next-link");
  });

  it("com conta mostra o selo Conectado, sem tokens no HTML", async () => {
    const acesso = "token-acesso-secreto-html";
    const refresh = "token-refresh-secreto-html";
    const acessoCifrado = cifrar(acesso);
    const refreshCifrado = cifrar(refresh);
    createClient.mockResolvedValue(
      clientePainel(1, {
        id: "conta-1",
        apelido: "LOJA_TESTE",
        access_token_cifrado: acessoCifrado,
        refresh_token_cifrado: refreshCifrado,
      }),
    );
    await renderPainel();

    expect(screen.getByText("Mercado Livre")).toBeInTheDocument();
    expect(screen.getByText("Conectado")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Importar anúncios" })).toBeInTheDocument();
    const html = document.body.innerHTML;
    expect(html).not.toContain(acesso);
    expect(html).not.toContain(refresh);
    expect(html).not.toContain(acessoCifrado);
    expect(html).not.toContain(refreshCifrado);
  });

  it("pede para conectar de novo quando o token não pode ser lido", async () => {
    createClient.mockResolvedValue(
      clientePainel(1, {
        id: "conta-1",
        apelido: "LOJA_TESTE",
        access_token_cifrado: "cifrado-invalido",
        refresh_token_cifrado: "cifrado-invalido",
      }),
    );
    await renderPainel();

    expect(screen.getByText("Conecte o Mercado Livre de novo.")).toBeInTheDocument();
    const conectar = screen.getByRole("link", { name: "Conectar Mercado Livre" });
    expect(conectar).toHaveAttribute("href", "/api/integracoes/mercadolivre/conectar");
    expect(conectar).not.toHaveAttribute("data-next-link");
  });

  it("mostra a mensagem de colaborador", async () => {
    createClient.mockResolvedValue(clientePainel(0));
    await renderPainel("operador");

    expect(
      screen.getByText("Entre com a conta principal do Mercado Livre, não com um colaborador."),
    ).toBeInTheDocument();
  });
});
