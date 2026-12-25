import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ExcluirPeca } from "./excluir-peca";

describe("ExcluirPeca", () => {
  it("não exclui ao clicar em Excluir peça: abre a confirmação com o nome e o aviso de que não tem volta", () => {
    const action = vi.fn();
    render(<ExcluirPeca action={action} titulo="Jaqueta jeans" />);

    fireEvent.click(screen.getByRole("button", { name: "Excluir peça" }));

    const dialogo = screen.getByRole("dialog", { name: "Excluir Jaqueta jeans?" });
    expect(dialogo).toHaveAttribute("aria-modal", "true");
    expect(dialogo).toHaveTextContent("Jaqueta jeans");
    expect(dialogo).toHaveTextContent("Esta exclusão não tem volta");
    expect(screen.getByRole("button", { name: "Cancelar" })).toHaveFocus();
    expect(screen.getByRole("button", { name: "Excluir" })).toBeInTheDocument();
    expect(action).not.toHaveBeenCalled();
  });

  it("cancela a exclusão e devolve o foco ao botão Excluir peça", () => {
    const action = vi.fn();
    render(<ExcluirPeca action={action} titulo="Jaqueta jeans" />);

    fireEvent.click(screen.getByRole("button", { name: "Excluir peça" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Excluir peça" })).toHaveFocus();
    expect(action).not.toHaveBeenCalled();
  });

  it("fecha a confirmação com Escape, sem excluir", () => {
    const action = vi.fn();
    render(<ExcluirPeca action={action} titulo="Jaqueta jeans" />);

    fireEvent.click(screen.getByRole("button", { name: "Excluir peça" }));
    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(action).not.toHaveBeenCalled();
  });

  it("só chama a exclusão depois de confirmar no diálogo", async () => {
    const action = vi.fn(async () => undefined);
    render(<ExcluirPeca action={action} titulo="Jaqueta jeans" />);

    fireEvent.click(screen.getByRole("button", { name: "Excluir peça" }));
    fireEvent.click(screen.getByRole("button", { name: "Excluir" }));

    expect(action).toHaveBeenCalledTimes(1);
  });

  it("se a exclusão falha, avisa no diálogo e deixa tentar de novo", async () => {
    const action = vi.fn(async () => ({ erro: "Não foi possível excluir a peça." }));
    render(<ExcluirPeca action={action} titulo="Jaqueta jeans" />);

    fireEvent.click(screen.getByRole("button", { name: "Excluir peça" }));
    const dialogo = within(screen.getByRole("dialog"));
    fireEvent.click(dialogo.getByRole("button", { name: "Excluir" }));

    expect(await dialogo.findByRole("alert")).toHaveTextContent("Não foi possível excluir a peça.");
    expect(dialogo.getByRole("button", { name: "Excluir" })).toBeEnabled();
  });
});
