import { render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PecaDaJuncao } from "@/lib/juncao";

const createClient = vi.fn();
const listarPecas = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createClient: () => createClient() }));
vi.mock("@/lib/catalogo", () => ({ listarPecas: (...args: unknown[]) => listarPecas(...args) }));
vi.mock("./actions", () => ({ juntarPecas: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));

const ml = { id: "a-ml", canal: "mercado_livre", status: "ativo", url: null, id_externo: "MLB1", foto_url: null };
const enjoei = { id: "a-enjoei", canal: "enjoei", status: "ativo", url: "https://www.enjoei.com.br/p/a", id_externo: null, foto_url: null };
const importada: PecaDaJuncao = { id: "importada", titulo: "Jaqueta Jeans Vintage", sku: null, quantidade: 10, custo_centavos: 0, anuncios: [ml] };
const manual: PecaDaJuncao = { id: "manual", titulo: "Jaqueta jeans", sku: "JAQ-1", quantidade: 1, custo_centavos: 3590, anuncios: [enjoei] };

/** `erros` faz falhar a consulta da peça com aquele id, ou a de vendas, na chave "pedidos". */
function comPecas(pecas: PecaDaJuncao[], vendas: { id: string }[] = [], erros: Record<string, { code: string }> = {}) {
  const responder = (chave: string, data: unknown) => erros[chave] ? { data: null, error: erros[chave] } : { data, error: null };
  createClient.mockResolvedValue({
    from: (tabela: string) => tabela === "pedidos"
      ? { select: () => ({ in: () => ({ limit: async () => responder("pedidos", vendas) }) }) }
      : {
        select: () => ({
          eq: (_: string, id: string) => ({ maybeSingle: async () => responder(id, pecas.find((peca) => peca.id === id) ?? null) }),
          order: () => ({ range: async () => ({ data: pecas, count: pecas.length, error: null }) }),
          in: (_: string, ids: string[]) => ({
            overrideTypes: async () => ({ data: pecas.filter(({ id }) => ids.includes(id)), error: null }),
          }),
        }),
      },
  });
}

async function abrir(parametros: Record<string, string> = {}, id = "importada") {
  const { default: JuntarPage } = await import("./page");
  // A página delega para um componente assíncrono, que o jsdom não resolve sozinho.
  const { type, props } = await JuntarPage({ params: Promise.resolve({ id }), searchParams: Promise.resolve(parametros) });
  render(await type(props));
}

describe("Juntar peças", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    comPecas([importada, manual]);
  });

  it("sugere só as peças de título parecido, sem a própria peça", async () => {
    comPecas([importada, { ...manual, id: "saia", titulo: "Saia jeans" }, manual]);
    await abrir();

    const itens = within(screen.getByRole("list")).getAllByRole("link");
    expect(itens).toHaveLength(1);
    expect(itens[0]).toHaveTextContent("Jaqueta jeansJAQ-1 · 1 unidade · Enjoei");
    expect(itens[0]).toHaveAttribute("href", "/pecas/importada/juntar?com=manual");
  });

  it("busca por título ou SKU e mostra também o que não é parecido", async () => {
    listarPecas.mockResolvedValue({ data: [{ ...manual, titulo: "Casaco azul" }], count: 1, error: null });
    await abrir({ busca: "JAQ-1" });

    expect(listarPecas).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ busca: "JAQ-1" }));
    expect(screen.getByText("Casaco azul")).toBeInTheDocument();
  });

  it("mostra as duas peças e avisa que o estoque não é somado", async () => {
    await abrir({ com: "manual" });

    expect(screen.getByRole("region", { name: "Peça que fica" })).toHaveTextContent("Jaqueta jeans");
    expect(screen.getByRole("region", { name: "Peça que sai" })).toHaveTextContent("10 unidades");
    const resultado = screen.getByRole("region", { name: "Como a peça vai ficar" });
    expect(resultado).toHaveTextContent("Estoque1 unidade");
    expect(resultado).toHaveTextContent("SKUJAQ-1");
    expect(resultado).toHaveTextContent("Os estoques não são somados: 10 unidades da peça que sai não entram na conta.");
    expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("pergunta quantas unidades restam quando a peça que sai teve venda", async () => {
    comPecas([importada, manual], [{ id: "pedido" }]);
    await abrir({ com: "manual" });

    const campo = screen.getByRole("spinbutton", { name: "Unidades que você ainda tem" });
    expect(campo).toBeRequired();
    expect(campo).toHaveValue(null);
    expect(campo).toHaveAttribute("max", "1");
  });

  it("exige a confirmação de que o outro anúncio do Enjoei saiu do ar", async () => {
    const outro = { ...enjoei, id: "a-outro", url: "https://www.enjoei.com.br/p/b" };
    comPecas([{ ...importada, anuncios: [ml, outro] }, manual]);
    await abrir({ com: "manual" });

    expect(screen.getByRole("checkbox", { name: "Já tirei esse anúncio do Enjoei" })).toBeRequired();
    expect(screen.getByRole("link", { name: "Abrir o anúncio que sai" })).toHaveAttribute("href", outro.url);
  });

  it("avisa para pausar o anúncio ativo quando a peça que fica já foi vendida", async () => {
    comPecas([importada, { ...manual, quantidade: 0, anuncios: [{ ...enjoei, status: "pausado" }] }]);
    await abrir({ com: "manual" });

    expect(screen.getByText(/Pause o anúncio que continua ativo: Mercado Livre\./)).toBeInTheDocument();
  });

  it("responde 404 para peça que não é do vendedor", async () => {
    await expect(abrir({}, "de-outro")).rejects.toThrow("NOT_FOUND");
    await expect(abrir({ com: "de-outro" })).rejects.toThrow("NOT_FOUND");
  });

  it("responde 404 para endereço que não é de uma peça", async () => {
    comPecas([importada], [], { "nao-e-uuid": { code: "22P02" } });

    await expect(abrir({}, "nao-e-uuid")).rejects.toThrow("NOT_FOUND");
    await expect(abrir({ com: "nao-e-uuid" })).rejects.toThrow("NOT_FOUND");
  });

  it("avisa quando a consulta da peça falha, em vez de responder que ela não existe", async () => {
    comPecas([importada, manual], [], { importada: { code: "57014" } });
    await abrir();

    expect(screen.getByRole("alert")).toHaveTextContent("Não foi possível carregar as peças. Tente novamente.");
    expect(screen.getByRole("link", { name: "Voltar para a peça" })).toHaveAttribute("href", "/pecas/importada");
    expect(listarPecas).not.toHaveBeenCalled();
  });

  // Peça escolhida: sem conexão, o código do erro vem vazio. Vendas: sem elas, o estoque previsto pode estar errado.
  it.each([
    ["da peça escolhida", { manual: { code: "" } }],
    ["das vendas", { pedidos: { code: "57014" } }],
  ])("não deixa juntar quando a consulta %s falha", async (_, erros: Record<string, { code: string }>) => {
    comPecas([importada, manual], [], erros);
    await abrir({ com: "manual" });

    expect(screen.getByRole("alert")).toHaveTextContent("Não foi possível carregar as peças. Tente novamente.");
    expect(screen.getByRole("link", { name: "Escolher outra peça" })).toHaveAttribute("href", "/pecas/importada/juntar");
    expect(screen.queryByRole("region", { name: "Como a peça vai ficar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Juntar peças" })).not.toBeInTheDocument();
  });
});
