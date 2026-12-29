import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { EstadoCodigo } from "./actions";
import { FormCodigo } from "./form-codigo";

type Entrar = (estado: EstadoCodigo, dados: FormData) => Promise<EstadoCodigo>;

describe("FormCodigo", () => {
  it("mantém e-mail e código na tela depois de um código errado", async () => {
    const entrar = vi.fn<Entrar>(async () => ({ erro: "Código errado." }));
    render(<FormCodigo entrar={entrar} />);

    fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "vendedor@pilar.test" } });
    fireEvent.change(screen.getByLabelText("Código"), { target: { value: "111111" } });
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Código errado.");
    expect(Object.fromEntries(entrar.mock.calls[0][1])).toMatchObject({
      email: "vendedor@pilar.test",
      codigo: "111111",
    });
    expect(screen.getByLabelText("E-mail")).toHaveValue("vendedor@pilar.test");
    expect(screen.getByLabelText("Código")).toHaveValue("111111");
    expect(screen.getByLabelText("Código")).toBeInvalid();
    expect(screen.getByText("O código funciona em qualquer navegador ou aparelho.")).toBeInTheDocument();
  });

  it("envia o e-mail e a hora do pedido já conhecidos", async () => {
    const entrar = vi.fn<Entrar>(async () => undefined);
    render(<FormCodigo entrar={entrar} email="vendedor@pilar.test" enviadoEm={1234} />);

    fireEvent.change(screen.getByLabelText("Código"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));

    await vi.waitFor(() => expect(entrar).toHaveBeenCalled());
    expect(Object.fromEntries(entrar.mock.calls[0][1])).toMatchObject({
      email: "vendedor@pilar.test",
      enviado_em: "1234",
      codigo: "123456",
    });
  });
});
