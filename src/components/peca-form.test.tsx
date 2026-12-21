import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PecaForm } from "./peca-form";

const acao = async () => undefined;

describe("PecaForm", () => {
  it("mostra a quantidade inicial da peça", () => {
    render(
      <PecaForm
        action={acao}
        rotulo="Salvar alterações"
        valores={{ titulo: "Jaqueta", quantidade: 1, custo: "35,90" }}
      />,
    );

    expect(screen.getByLabelText("Quantidade")).toHaveValue(1);
  });

  it("atualiza a quantidade depois da venda no Enjoei, para Salvar alterações não devolver a peça ao estoque", () => {
    const { rerender } = render(
      <PecaForm
        action={acao}
        rotulo="Salvar alterações"
        valores={{ titulo: "Jaqueta", quantidade: 1, custo: "35,90" }}
      />,
    );

    expect(screen.getByLabelText("Quantidade")).toHaveValue(1);

    // Depois de venderNoEnjoei a página revalida e a peça chega com estoque zerado.
    rerender(
      <PecaForm
        action={acao}
        rotulo="Salvar alterações"
        valores={{ titulo: "Jaqueta", quantidade: 0, custo: "35,90" }}
      />,
    );

    expect(screen.getByLabelText("Quantidade")).toHaveValue(0);
  });
});
