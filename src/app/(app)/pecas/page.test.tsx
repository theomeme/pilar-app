import { render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const createClient = vi.fn();
const redirect = vi.fn((destino: string) => {
  throw new Error(`REDIRECT ${destino}`);
});

vi.mock("@/lib/supabase/server", () => ({ createClient: () => createClient() }));
vi.mock("next/navigation", () => ({
  redirect: (destino: string) => redirect(destino),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ children, ...props }: ComponentProps<"a">) => <a {...props}>{children}</a>,
}));

const listaFalhou = {
  data: null,
  count: null,
  error: { code: "57014", message: "canceling statement due to statement timeout" },
};

// As contagens vão por HEAD. Sem corpo na resposta, o 404 chega com `error` null.
const contagemFalhou = [
  ["500", { count: null, error: { message: "" } }],
  ["404", { count: null, error: null }],
] as const;

/** Todo filtro devolve a própria consulta, e o await entrega a resposta. */
function consulta(resposta: object) {
  const filtro = () => encadeada;
  const encadeada: Promise<object> = Object.assign(Promise.resolve(resposta), {
    eq: filtro,
    gt: filtro,
    is: filtro,
    not: filtro,
    or: filtro,
    order: filtro,
    range: filtro,
    overrideTypes: filtro,
  });
  return encadeada;
}

function clienteCatalogo(lista: object, contagem: object) {
  return {
    from: vi.fn(() => ({
      select: vi.fn((_: string, opcoes: { head: boolean }) => consulta(opcoes.head ? contagem : lista)),
    })),
  };
}

async function renderPecas(parametros: Record<string, string> = {}) {
  const { default: PecasPage } = await import("./page");
  return render(await PecasPage({ searchParams: Promise.resolve(parametros) }));
}

describe("Peças", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(contagemFalhou)("só diz 0 peças quando o banco respondeu, e mostra – no %s", async (_, contagem) => {
    createClient.mockResolvedValue(
      clienteCatalogo({ data: [], count: 0, error: null }, { count: 0, error: null }),
    );
    const { unmount } = await renderPecas();
    expect(screen.getByText("0 peças")).toBeInTheDocument();
    expect(screen.getByText("Nenhuma peça cadastrada ainda.")).toBeInTheDocument();
    unmount();

    createClient.mockResolvedValue(clienteCatalogo(listaFalhou, contagem));
    await renderPecas();

    expect(screen.getByText("– peças")).toBeInTheDocument();
    expect(screen.queryByText("0 peças")).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Não foi possível carregar as peças. Tente novamente.",
    );
  });

  it("mantém o total e as páginas quando só a lista falha, sem inventar o intervalo", async () => {
    createClient.mockResolvedValue(clienteCatalogo(listaFalhou, { count: 20, error: null }));
    await renderPecas({ pagina: "2" });

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText(/ de 20 peças/)).not.toBeInTheDocument();
    expect(screen.getAllByText("20 peças")).toHaveLength(2);
    expect(screen.getByRole("link", { name: "Página 3" })).toHaveAttribute("href", "/pecas?pagina=3");
  });

  it.each(contagemFalhou)("só troca de página quando sabe o total, e fica nela no %s", async (_, contagem) => {
    createClient.mockResolvedValue(clienteCatalogo(listaFalhou, { count: 5, error: null }));
    await expect(renderPecas({ pagina: "2" })).rejects.toThrow("REDIRECT /pecas");
    redirect.mockClear();

    createClient.mockResolvedValue(clienteCatalogo(listaFalhou, contagem));
    await renderPecas({ pagina: "2" });

    expect(redirect).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });
});
