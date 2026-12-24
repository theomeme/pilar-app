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
});
