import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AnunciosVinculados } from "./anuncios-vinculados";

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
