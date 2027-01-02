import { fireEvent, render, screen, within } from "@testing-library/react";
import { randomBytes } from "node:crypto";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
vi.mock("./actions", () => ({
  configurarAlertasPausa: vi.fn(async () => undefined),
  configurarSincronizacao: vi.fn(async () => undefined),
  ligarBaixaVendas: vi.fn(async () => undefined),
  simularVenda: vi.fn(async () => undefined),
  simularVendaAnterior: vi.fn(async () => undefined),
  sincronizarAgora: vi.fn(async () => undefined),
}));

/** `respostas` troca o que uma consulta devolve. Sem ela, a conta está conectada e nada falha. */
function clienteCanais(respostas: Partial<Record<"conta" | "enjoei" | "sincronizacao" | "importados" | "ponto", object>> = {}) {
  const conta = respostas.conta ?? {
    data: {
      id: "conta-1",
      apelido: "LOJA_TESTE",
      id_externo: "1001",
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
    auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) },
    from: vi.fn((tabela: string) => ({
      select: vi.fn((campos: string, opcoes?: { head: boolean }) => ({
        maybeSingle: vi.fn(async () => ({ data: null, error: null })),
        eq: vi.fn((coluna: string) => {
          if (tabela === "contas_canal") return { maybeSingle: vi.fn(async () => conta) };
          if (tabela === "sincronizacao_conta") {
            return { maybeSingle: vi.fn(async () => respostas.sincronizacao ?? { data: null, error: null }) };
          }
          if (tabela === "ponto_baixa_loja") {
            return {
              eq: vi.fn(() => ({
                maybeSingle: vi.fn(async () => respostas.ponto ?? { data: null, error: null }),
              })),
            };
          }
          if (tabela === "produtos") return Promise.resolve({ count: 5, error: null });
          if (coluna === "canal") {
            return { not: vi.fn(async () => respostas.enjoei ?? { count: 3, error: null }) };
          }
          if (coluna === "user_id") {
            return {
              eq: vi.fn(() => {
                if (campos === "criado_em") {
                  return {
                    order: vi.fn(() => ({
                      limit: vi.fn(() => ({
                        maybeSingle: vi.fn(async () => ({ data: { criado_em: "2026-12-25T17:00:00Z" }, error: null })),
                      })),
                    })),
                  };
                }
                return Promise.resolve(respostas.importados ?? { count: 2, error: null });
              }),
            };
          }
          if (opcoes?.head && coluna === "conta_id") {
            return { eq: vi.fn(async () => ({ count: 4, error: null })) };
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
    for (const variavel of ["SYNC_VENDAS", "SYNC_PAUSA", "ML_MOCK"]) vi.stubEnv(variavel, "");
  });
  afterEach(() => vi.unstubAllEnvs());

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

  describe("reconectar sem desconectar", () => {
    const reconectar = () => canal("Mercado Livre").queryByRole("link", { name: "Reconectar conta" });

    it("com a conta conectada, dá para renovar a permissão sem soltar os anúncios", async () => {
      createClient.mockResolvedValue(clienteCanais());
      await renderCanais();

      expect(reconectar()).toHaveAttribute("href", "/api/integracoes/mercadolivre/conectar");
    });

    it("quando a conexão caiu, só o botão principal reconecta", async () => {
      const conta = { data: { id: "conta-1", access_token_cifrado: null, refresh_token_cifrado: null }, error: null };
      createClient.mockResolvedValue(clienteCanais({ conta }));
      await renderCanais();

      expect(canal("Mercado Livre").getByRole("link", { name: "Reconectar Mercado Livre" })).toBeInTheDocument();
      expect(reconectar()).not.toBeInTheDocument();
    });
  });

  describe("sincronização", () => {
    const opcoes = () =>
      canal("Mercado Livre").queryAllByRole("listitem").map((item) => item.querySelector("h3")?.textContent);

    it("com as variáveis vazias, a tela não mostra nem consulta nada", async () => {
      const cliente = clienteCanais();
      createClient.mockResolvedValue(cliente);
      await renderCanais();

      expect(opcoes()).toEqual([]);
      expect(cliente.from).not.toHaveBeenCalledWith("sincronizacao_conta");
    });

    it("mostra só a opção liberada no ambiente", async () => {
      vi.stubEnv("SYNC_VENDAS", "1");
      createClient.mockResolvedValue(clienteCanais());
      await renderCanais();

      expect(opcoes()).toEqual(["Baixa automática"]);
      expect(canal("Mercado Livre").getByText("Desligada")).toBeInTheDocument();
      expect(canal("Mercado Livre").queryByRole("button", { name: "Sincronizar agora" })).not.toBeInTheDocument();
      expect(canal("Mercado Livre").queryByRole("button", { name: /Simular/ })).not.toBeInTheDocument();
    });

    it("mostra até quando as vendas foram conferidas, no horário de São Paulo, e o erro da última vez", async () => {
      vi.stubEnv("SYNC_VENDAS", "1");
      createClient.mockResolvedValue(clienteCanais({
        sincronizacao: {
          data: { vendas_ativas: true, pausa_ativa: false, vendas_conferidas_em: "2026-12-29T15:20:00Z", ultimo_erro: "sem_permissao" },
          error: null,
        },
      }));
      await renderCanais();

      expect(canal("Mercado Livre").getByText("Vendas conferidas até 29/12/2026, 12:20.")).toBeInTheDocument();
      expect(canal("Mercado Livre").getByRole("alert")).toHaveTextContent(
        "O Pilar não conseguiu acessar suas vendas. Reconecte a conta do Mercado Livre.",
      );
    });

    it.each([true, false])("ao desconectar, só diz que a baixa automática para se ela está ligada (%s)", async (vendas_ativas) => {
      vi.stubEnv("SYNC_VENDAS", "1");
      createClient.mockResolvedValue(clienteCanais({ sincronizacao: { data: { vendas_ativas, pausa_ativa: false }, error: null } }));
      await renderCanais();

      fireEvent.click(screen.getByRole("button", { name: "Desconectar conta" }));

      const texto = screen.getByRole("dialog").textContent;
      expect(texto?.includes("a baixa automática para de funcionar")).toBe(vendas_ativas);
    });

    it("mostra o que o vendedor ligou, e o botão de teste no modo simulado", async () => {
      for (const variavel of ["SYNC_VENDAS", "SYNC_PAUSA", "ML_MOCK"]) vi.stubEnv(variavel, "1");
      const sincronizacao = { data: { vendas_ativas: false, pausa_ativa: true }, error: null };
      createClient.mockResolvedValue(clienteCanais({ sincronizacao }));
      await renderCanais();

      expect(opcoes()).toEqual(["Baixa automática", "Pausa automática"]);
      expect(canal("Mercado Livre").getAllByRole("status").map((selo) => selo.textContent)).toEqual(["Desligada", "Ligada"]);
      expect(canal("Mercado Livre").getByRole("button", { name: "Sincronizar agora" })).toBeInTheDocument();
      expect(canal("Mercado Livre").getByRole("button", { name: "Simular venda no Mercado Livre" })).toBeInTheDocument();
    });

    it("conta os anúncios do vendedor, mesmo depois de desconectar e conectar de novo", async () => {
      vi.stubEnv("SYNC_VENDAS", "1");
      const cliente = clienteCanais();
      createClient.mockResolvedValue(cliente);
      await renderCanais();

      const eqs = (no: { eq?: { mock: { calls: string[][]; results: { value: unknown }[] } } } | undefined): string[][] => {
        if (!no?.eq) return [];
        return no.eq.mock.calls.flatMap((chamada, i) => [chamada, ...eqs(no.eq!.mock.results[i]?.value as typeof no)]);
      };
      const filtros = cliente.from.mock.results.flatMap((resultado, i) => {
        if (cliente.from.mock.calls[i][0] !== "anuncios") return [];
        return resultado.value.select.mock.results.flatMap((select: { value: Parameters<typeof eqs>[0] }) => eqs(select.value));
      });
      expect(filtros).toContainEqual(["user_id", "user-1"]);
      expect(filtros).toContainEqual(["canal", "mercado_livre"]);
      fireEvent.click(canal("Mercado Livre").getByRole("button", { name: "Ligar" }));
      expect(screen.getByRole("dialog", { name: "Quais vendas descontar do estoque?" })).toBeInTheDocument();
    });

    it.each([
      ["a importação, se nunca ligou", null, "Desde a importação, em 25/12/2026"],
      ["o corte, se ainda não conferiu", { vendas_conferidas_em: null, vendas_desde: "2026-12-28T10:00:00Z" }, "Desde 28/12/2026, 07:00"],
      ["a última conferência", { vendas_conferidas_em: "2026-12-29T17:05:00Z", vendas_desde: "2026-12-28T10:00:00Z" }, "Desde 29/12/2026, 14:05"],
    ])("a primeira escolha parte de onde a baixa vai descontar: %s", async (_, situacao, titulo) => {
      vi.stubEnv("SYNC_VENDAS", "1");
      const data = situacao && { vendas_ativas: false, pausa_ativa: false, ...situacao };
      createClient.mockResolvedValue(clienteCanais({ sincronizacao: { data, error: null } }));
      await renderCanais();

      fireEvent.click(canal("Mercado Livre").getByRole("button", { name: "Ligar" }));
      expect(screen.getByText(titulo)).toBeInTheDocument();
    });

    it("depois de reconectar a mesma loja, a primeira opção parte do ponto guardado", async () => {
      vi.stubEnv("SYNC_VENDAS", "1");
      createClient.mockResolvedValue(clienteCanais({
        ponto: { data: { vendas_desde: "2026-12-29T17:05:00Z", vendas_conferidas_em: "2026-12-29T18:00:00Z" }, error: null },
      }));
      await renderCanais();

      fireEvent.click(canal("Mercado Livre").getByRole("button", { name: "Ligar" }));

      expect(screen.getByText("Desde 29/12/2026, 15:00")).toBeInTheDocument();
      expect(screen.queryByText(/Desde a importação/)).not.toBeInTheDocument();
    });

    it("se a contagem dos anúncios falha, avisa em vez de ligar sem a escolha", async () => {
      vi.stubEnv("SYNC_VENDAS", "1");
      createClient.mockResolvedValue(clienteCanais({ importados: { count: null, error: { code: "57014" } } }));
      await renderCanais();

      expect(canal("Mercado Livre").getByRole("alert")).toHaveTextContent(
        "Não foi possível carregar a sincronização. Tente novamente.",
      );
      expect(canal("Mercado Livre").queryByRole("button", { name: "Ligar" })).not.toBeInTheDocument();
    });

    it("se a consulta falha, avisa em vez de dizer que está desligada", async () => {
      vi.stubEnv("SYNC_VENDAS", "1");
      createClient.mockResolvedValue(clienteCanais({ sincronizacao: { data: null, error: { code: "57014" } } }));
      await renderCanais();

      expect(canal("Mercado Livre").getByRole("alert")).toHaveTextContent(
        "Não foi possível carregar a sincronização. Tente novamente.",
      );
      expect(canal("Mercado Livre").queryByText("Desligada")).not.toBeInTheDocument();
    });
  });
});
