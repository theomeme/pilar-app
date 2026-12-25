import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const createClient = vi.fn();
const revalidatePath = vi.fn();

vi.mock("@/lib/supabase/server", () => ({ createClient: () => createClient() }));
vi.mock("next/cache", () => ({ revalidatePath: (caminho: string) => revalidatePath(caminho) }));

type Linha = Record<string, unknown>;

/** O que a ficha usa do Supabase: uma peça em memória, que só muda se todos os filtros baterem. */
function bancoComPeca(peca: Linha) {
  function consultar(tabela: string) {
    const filtros: [string, unknown][] = [];
    let mudanca: Linha | undefined;
    const executar = () => {
      const achou = tabela === "produtos" && filtros.every(([coluna, valor]) => peca[coluna] === valor);
      if (achou) Object.assign(peca, mudanca);
      return { data: achou ? [{ ...peca }] : [], error: null };
    };
    const consulta = {
      select: () => consulta,
      delete: () => consulta,
      update: (dados: Linha) => {
        mudanca = dados;
        return consulta;
      },
      eq: (coluna: string, valor: unknown) => {
        filtros.push([coluna, valor]);
        return consulta;
      },
      maybeSingle: async () => ({ data: executar().data[0] ?? null, error: null }),
      then: (seguir: (resposta: ReturnType<typeof executar>) => unknown) => Promise.resolve(executar()).then(seguir),
    };
    return consulta;
  }
  return { auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) }, from: consultar };
}

describe("ficha aberta em duas abas", () => {
  let peca: Linha;

  beforeEach(async () => {
    vi.clearAllMocks();
    peca = {
      id: "peca-1",
      user_id: "user-1",
      titulo: "Jaqueta",
      sku: null,
      quantidade: 1,
      custo_centavos: 3590,
      atualizado_em: "2026-12-24T10:00:00.123456+00:00",
      anuncios: [],
    };
    createClient.mockResolvedValue(bancoComPeca(peca));
    const { default: PecaPage } = await import("./page");
    render(await PecaPage({ params: Promise.resolve({ id: "peca-1" }) }));
  });

  async function salvarTitulo(titulo: string) {
    fireEvent.change(screen.getByLabelText("Título da peça"), { target: { value: titulo } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));
    await waitFor(() => expect(revalidatePath).toHaveBeenCalledWith("/pecas/peca-1"));
  }

  it("salvar a aba antiga não devolve ao estoque a peça vendida na outra", async () => {
    Object.assign(peca, { quantidade: 0, atualizado_em: "2026-12-24T10:05:00.654321+00:00" });

    await salvarTitulo("Jaqueta jeans");

    expect(peca).toMatchObject({ quantidade: 0, titulo: "Jaqueta" });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Esta peça mudou depois que você abriu a página. Veja os dados atuais e refaça sua alteração.",
    );
  });

  it("salva normalmente quando a peça não mudou", async () => {
    await salvarTitulo("Jaqueta jeans");

    expect(peca).toMatchObject({ quantidade: 1, titulo: "Jaqueta jeans" });
    expect(await screen.findByRole("status")).toHaveTextContent("Alterações salvas.");
  });
});
