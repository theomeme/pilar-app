import { render, screen, within } from "@testing-library/react";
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

const peca = {
  id: "peca-1",
  titulo: "Jaqueta jeans",
  sku: null,
  quantidade: 2,
  custo_centavos: 5000,
  anuncios: [],
};

const semResposta = {
  data: null,
  error: { code: "57014", message: "canceling statement due to statement timeout" },
};

/** `falhas` troca a resposta de uma consulta pela que o cliente do Supabase devolve no erro. */
function clientePainel(
  pecas: number | null,
  conta: Record<string, unknown> | null = null,
  estoque?: { pecas: number; valor_centavos: number; pecas_sem_preco: number },
  falhas: Partial<Record<"estoque" | "conta" | "recentes" | "total", object>> = {},
) {
  return {
    from: vi.fn((tabela: string) => {
      if (tabela === "valor_estoque") {
        return {
          select: vi.fn(() => ({
            maybeSingle: vi.fn(async () => falhas.estoque ?? {
              data:
                estoque ??
                (pecas === null
                  ? null
                  : { pecas, valor_centavos: pecas * 3590, pecas_sem_preco: 0 }),
              error: null,
            }),
          })),
        };
      }
      if (tabela === "produtos") {
        const consulta = {
          order: vi.fn(() => consulta),
          limit: vi.fn(() => consulta),
          overrideTypes: vi.fn(async () => falhas.recentes ?? { data: pecas ? [peca] : [], error: null }),
        };
        const total = falhas.total ?? { count: pecas ?? 0, error: null };
        return { select: vi.fn((_, opcoes) => opcoes?.head ? total : consulta) };
      }
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            maybeSingle: vi.fn(async () => falhas.conta ?? { data: conta, error: null }),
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

  it("mostra 0 peças em estoque quando o vendedor ainda não tem estoque", async () => {
    createClient.mockResolvedValue(clientePainel(null));
    await renderPainel();

    expect(screen.getByText("0 peças em estoque")).toBeInTheDocument();
    expect(screen.getByText("Valor do estoque")).toBeInTheDocument();
  });

  it("mostra 1 peça em estoque no singular", async () => {
    createClient.mockResolvedValue(clientePainel(1));
    await renderPainel();

    expect(screen.getByText("1 peça em estoque")).toBeInTheDocument();
    expect(screen.queryByText("1 peças em estoque")).not.toBeInTheDocument();
  });

  it("mostra o plural com várias peças", async () => {
    createClient.mockResolvedValue(clientePainel(2));
    await renderPainel();

    expect(screen.getByText("2 peças em estoque")).toBeInTheDocument();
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
    expect(screen.getByText("10 peças em estoque")).toBeInTheDocument();
  });

  it("mostra o total com um anúncio de R$ 3.000 e 9.999 unidades", async () => {
    createClient.mockResolvedValue(
      clientePainel(2, null, { pecas: 10000, valor_centavos: 2_999_712_050, pecas_sem_preco: 0 }),
    );
    await renderPainel();

    expect(screen.getByText("R$ 29.997.120,50")).toBeInTheDocument();
    expect(screen.getByText("10000 peças em estoque")).toBeInTheDocument();
  });

  it("avisa quando a consulta do estoque falha, sem mostrar R$ 0,00 nem contagens", async () => {
    createClient.mockResolvedValue(
      clientePainel(2, null, undefined, {
        estoque: { data: null, error: { code: "22003", message: "integer out of range" } },
      }),
    );
    await renderPainel();

    const cartao = within(screen.getByRole("region", { name: "Valor do estoque" }));
    expect(cartao.getByRole("alert")).toHaveTextContent(
      "Não foi possível calcular o valor. Tente novamente.",
    );
    expect(cartao.queryByText(/R\$|\d/)).not.toBeInTheDocument();
    expect(cartao.queryByRole("button")).not.toBeInTheDocument();
  });

  // A contagem vai por HEAD. Sem corpo na resposta, o 404 chega com `error` null.
  it.each([
    ["500", { count: null, error: { message: "" } }],
    ["404", { count: null, error: null }],
  ])("mostra – em Com preço quando a contagem de peças falha com %s", async (_, total) => {
    createClient.mockResolvedValue(
      clientePainel(2, null, { pecas: 2, valor_centavos: 10000, pecas_sem_preco: 1 }, { total }),
    );
    await renderPainel();

    const cartao = within(screen.getByRole("region", { name: "Valor do estoque" }));
    expect(cartao.getByText("Com preço", { selector: "dt" }).nextElementSibling).toHaveTextContent(/^–$/);
    expect(cartao.getByText("R$ 100,00")).toBeInTheDocument();
    expect(cartao.getByText("2 peças em estoque")).toBeInTheDocument();
    expect(cartao.getByText("1 peça ficou de fora do total.")).toBeInTheDocument();
  });

  it("avisa quando as peças recentes não carregam, sem dizer que não há peças", async () => {
    createClient.mockResolvedValue(clientePainel(2, null, undefined, { recentes: semResposta }));
    await renderPainel();

    const recentes = within(screen.getByRole("region", { name: "Peças recentes" }));
    expect(recentes.getByRole("alert")).toHaveTextContent(
      "Não foi possível carregar as peças. Tente novamente.",
    );
    expect(recentes.queryByText("Nenhuma peça cadastrada ainda.")).not.toBeInTheDocument();
    expect(screen.getByText("2 peças em estoque")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Conectar Mercado Livre" })).toBeInTheDocument();
  });

  it("não oferece conectar o Mercado Livre quando a consulta da conta falha", async () => {
    createClient.mockResolvedValue(clientePainel(2, null, undefined, { conta: semResposta }));
    await renderPainel();

    const lista = within(screen.getByRole("region", { name: "Canais de venda" }));
    expect(lista.getByRole("alert")).toHaveTextContent(
      "Não foi possível carregar a conta. Tente novamente.",
    );
    const resumoCelular = within(screen.getByRole("link", { name: /^Canais de venda/ }));
    expect(resumoCelular.getByRole("alert")).toHaveTextContent(
      "Não foi possível carregar os canais. Tente novamente.",
    );
    expect(screen.queryByRole("link", { name: /conectar/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/conectar|conectado/i)).not.toBeInTheDocument();
    expect(lista.getByText("Manual")).toBeInTheDocument();
    expect(lista.getByText("Em breve")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Importar anúncios" })).toHaveAttribute(
      "href",
      "/canais?importar=1",
    );
    expect(screen.getByText("2 peças em estoque")).toBeInTheDocument();
    expect(screen.getAllByText("Jaqueta jeans")).not.toHaveLength(0);
  });

  it("diz quantas peças sem preço de venda ficaram de fora do total", async () => {
    createClient.mockResolvedValue(
      clientePainel(2, null, { pecas: 2, valor_centavos: 10000, pecas_sem_preco: 1 }),
    );
    await renderPainel();

    expect(screen.getByText("1 peça ficou de fora do total.")).toBeInTheDocument();
  });

  it("sem conta mostra o botão de conectar o Mercado Livre", async () => {
    createClient.mockResolvedValue(clientePainel(0));
    await renderPainel();

    const conectar = screen.getByRole("link", { name: "Conectar Mercado Livre" });
    expect(conectar.tagName).toBe("A");
    expect(conectar).toHaveAttribute("href", "/api/integracoes/mercadolivre/conectar");
    expect(conectar).not.toHaveAttribute("data-next-link");
    expect(screen.getByRole("link", { name: "Ver todas" })).toHaveAttribute(
      "data-next-link",
    );
    expect(screen.queryByRole("button", { name: "Importar anúncios" })).not.toBeInTheDocument();
  });

  it("o botão de conectar é uma âncora comum, não um Link do Next.js", async () => {
    createClient.mockResolvedValue(clientePainel(0));
    await renderPainel();

    const conectar = screen.getByRole("link", { name: "Conectar Mercado Livre" });
    expect(conectar).toBeInstanceOf(HTMLAnchorElement);
    expect(conectar).not.toHaveAttribute("data-next-link");
  });

  it("com conta mostra o status e o acesso à importação sem expor tokens", async () => {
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

    expect(screen.getByText("Conectado")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Importar anúncios" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Gerenciar" })).toHaveAttribute("href", "/canais");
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

    const conectar = screen.getByRole("link", { name: "Reconectar Mercado Livre" });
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
