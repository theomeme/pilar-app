import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AnunciosVinculados } from "./anuncios-vinculados";
import type { SituacaoPausa } from "@/lib/pausas";

const { confirmarPausa } = vi.hoisted(() => ({
  confirmarPausa: vi.fn(async () => ({ ok: "Anúncio marcado como pausado." })),
}));
vi.mock("@/app/(app)/actions", () => ({ confirmarPausa, reenviarPausa: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

describe("AnunciosVinculados", () => {
  it("mostra Sem anúncio quando a peça não tem anúncio vinculado", () => {
    render(<AnunciosVinculados anuncios={[]} />);

    expect(screen.getByRole("heading", { name: "Anúncios vinculados" })).toBeInTheDocument();
    expect(screen.getByText("Sem anúncio")).toBeInTheDocument();
  });

  it("mostra Sem anúncio quando a lista vem vazia do banco", () => {
    render(<AnunciosVinculados anuncios={null} />);

    expect(screen.getByText("Sem anúncio")).toBeInTheDocument();
  });

  it("mostra o canal e o status Ativo com texto", () => {
    render(
      <AnunciosVinculados
        anuncios={[{ id: "a1", canal: "enjoei", status: "ativo" }]}
      />,
    );

    expect(screen.getByText("Enjoei")).toBeInTheDocument();
    expect(screen.getByText("Ativo")).toBeInTheDocument();
    expect(screen.queryByText("Sem anúncio")).not.toBeInTheDocument();
  });

  it("mostra Pausado depois que a venda zera o estoque", () => {
    render(
      <AnunciosVinculados
        anuncios={[{ id: "a1", canal: "enjoei", status: "pausado" }]}
      />,
    );

    expect(screen.getByText("Enjoei")).toBeInTheDocument();
    expect(screen.getByText("Pausado")).toBeInTheDocument();
  });

  it("mostra Encerrado e os outros canais vinculados", () => {
    render(
      <AnunciosVinculados
        anuncios={[
          { id: "a1", canal: "mercado_livre", status: "encerrado" },
          { id: "a2", canal: "amazon", status: "ativo" },
        ]}
      />,
    );

    expect(screen.getByText("Mercado Livre")).toBeInTheDocument();
    expect(screen.getByText("Encerrado")).toBeInTheDocument();
    expect(screen.getByText("Amazon")).toBeInTheDocument();
    expect(screen.getByText("Ativo")).toBeInTheDocument();
  });

  it("mostra o código e o link do anúncio do Mercado Livre", () => {
    const url = "https://produto.mercadolivre.com.br/MLB1001";
    render(
      <AnunciosVinculados
        anuncios={[{ id: "a1", canal: "mercado_livre", status: "ativo", id_externo: "MLB1001", url }]}
      />,
    );

    expect(screen.getByText("MLB1001")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir anúncio" })).toHaveAttribute("href", url);
  });
});

describe("pausa do Mercado Livre na ficha", () => {
  const anuncios = [{ id: "a1", canal: "mercado_livre", status: "pausado", id_externo: "MLB1001" }];
  const pausa: SituacaoPausa = {
    anuncio_id: "a1", resultado: null, pendente: true, automatica: true, erro: null, reenviavel: true,
  };

  it("mostra a pendência mesmo quando o status importado era Pausado", () => {
    render(<AnunciosVinculados anuncios={anuncios} pausas={[pausa]} pausaLiberada />);
    expect(screen.getByText("Pausa pendente")).toBeInTheDocument();
    expect(screen.queryByText("Pausado", { exact: true })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir anúncio" })).toHaveAttribute("href", "https://produto.mercadolivre.com.br/MLB-1001");
  });

  it("oferece reconexão, reenvio explícito e confirmação manual em caso de erro de permissão", async () => {
    render(<AnunciosVinculados anuncios={anuncios} pausas={[{ ...pausa, automatica: false, erro: "ml_403" }]} pausaLiberada />);
    expect(screen.getByRole("link", { name: /Reconecte o Mercado Livre/ })).toHaveAttribute("href", "/canais");
    expect(screen.getByRole("button", { name: "Tentar pausa novamente" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Já pausei" }));
    await waitFor(() => expect(confirmarPausa).toHaveBeenCalledExactlyOnceWith("a1"));
  });

  it.each([
    ["pausado_pelo_pilar", "Pausado pelo Pilar"],
    ["confirmado_manualmente", "Confirmado por você"],
    ["pausado_apos_reposicao", /Há estoque, mas o anúncio ficou pausado/],
  ] as const)("mostra Pausado com o resultado %s", (resultado, texto) => {
    render(<AnunciosVinculados anuncios={anuncios} pausas={[{ ...pausa, pendente: false, automatica: false, resultado }]} />);
    expect(screen.getByText("Pausado", { exact: true })).toBeInTheDocument();
    expect(screen.getByText(texto)).toBeInTheDocument();
  });
});
