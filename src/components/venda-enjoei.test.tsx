import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Estado } from "@/app/(app)/pecas/actions";
import { VendaEnjoei } from "./venda-enjoei";

function abrir(action: (estado: Estado, dados: FormData) => Promise<Estado>, quantidade = 1) {
  render(<VendaEnjoei action={action} titulo="Jaqueta jeans" sku={null} quantidade={quantidade} preco={8990} foto={null} />);
}

describe("VendaEnjoei", () => {
  it("sugere o preço do anúncio, registra a venda e fecha o diálogo", async () => {
    const action = vi.fn<(estado: Estado, dados: FormData) => Promise<Estado>>(async () => ({ ok: "Venda registrada." }));
    abrir(action);
    fireEvent.click(screen.getByRole("button", { name: "Vendi no Enjoei" }));

    expect(screen.getByText("Esta é a última unidade.")).toBeInTheDocument();
    expect(screen.getByLabelText("Preço de venda")).toHaveValue("R$ 89,90");
    fireEvent.click(screen.getByRole("button", { name: "Confirmar venda" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Venda registrada.");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(action.mock.calls[0][1].get("preco")).toBe("R$ 89,90");
  });

  it("se a venda não é registrada, avisa e mantém o preço digitado", async () => {
    abrir(async () => ({ erro: "Preço inválido. Use por exemplo 89,90." }));
    fireEvent.click(screen.getByRole("button", { name: "Vendi no Enjoei" }));
    fireEvent.change(screen.getByLabelText("Preço de venda"), { target: { value: "oitenta" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar venda" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Preço inválido.");
    expect(screen.getByLabelText("Preço de venda")).toHaveValue("oitenta");
  });

  it("sem estoque não deixa registrar a venda", () => {
    abrir(async () => undefined, 0);

    expect(screen.getByRole("button", { name: "Sem estoque" })).toBeDisabled();
  });
});
