import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { VendaEnjoei } from "./venda-enjoei";

describe("VendaEnjoei", () => {
  it("abre o modal de registrar venda e mantém o preço obrigatório no fluxo", () => {
    const action = vi.fn(async () => undefined);
    render(
      <VendaEnjoei
        action={action}
        semEstoque={false}
        titulo="Jaqueta jeans"
        sku="JAQ-042"
        quantidade={1}
        precoAnunciado={19000}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Vendi no Enjoei" }));
    expect(screen.getByRole("dialog", { name: "Registrar venda" })).toBeInTheDocument();
    expect(screen.getByLabelText("Preço de venda (R$)")).toBeInTheDocument();
    expect(screen.getByText("Esta é a última unidade.")).toBeInTheDocument();
    expect(action).not.toHaveBeenCalled();
  });

  it("desabilita a venda quando a peça está sem estoque", () => {
    render(
      <VendaEnjoei
        action={vi.fn(async () => undefined)}
        semEstoque
        titulo="Jaqueta jeans"
        quantidade={0}
        precoAnunciado={19000}
      />,
    );

    expect(screen.getByRole("button", { name: "Sem estoque" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Vendi no Enjoei" })).not.toBeInTheDocument();
  });
});
