import { fireEvent, render, screen } from "@testing-library/react";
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

  it("mantém o que o vendedor digitou quando a peça não é salva", async () => {
    render(<PecaForm action={async () => ({ erro: "Custo inválido. Use por exemplo 35,90." })} rotulo="Cadastrar peça" nova />);

    fireEvent.change(screen.getByLabelText("Título da peça"), { target: { value: "Jaqueta jeans" } });
    fireEvent.change(screen.getByLabelText("Custo unitário"), { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar peça" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Custo inválido.");
    expect(screen.getByLabelText("Título da peça")).toHaveValue("Jaqueta jeans");
    expect(screen.getByLabelText("Custo unitário")).toHaveValue("abc");
  });

  it("volta a mostrar o que está no banco quando a peça muda por fora", () => {
    const ficha = (versao: string, quantidade: number) => (
      <PecaForm action={acao} versao={versao} rotulo="Salvar alterações" valores={{ titulo: "Jaqueta", quantidade, custo: "35,90" }} />
    );
    const { rerender } = render(ficha("v1", 2));
    fireEvent.change(screen.getByLabelText("Título da peça"), { target: { value: "Jaqueta jeans" } });
    fireEvent.change(screen.getByLabelText("Quantidade"), { target: { value: "5" } });

    // A página recarrega sem mudança na peça: o que o vendedor digitou fica.
    rerender(ficha("v1", 2));
    expect(screen.getByLabelText("Título da peça")).toHaveValue("Jaqueta jeans");
    expect(screen.getByLabelText("Quantidade")).toHaveValue(5);

    // Uma venda muda a peça: salvar o 5 devolveria unidades vendidas ao estoque.
    rerender(ficha("v2", 1));
    expect(screen.getByLabelText("Título da peça")).toHaveValue("Jaqueta");
    expect(screen.getByLabelText("Quantidade")).toHaveValue(1);
  });
});
