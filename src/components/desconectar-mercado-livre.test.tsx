import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DesconectarMercadoLivre } from "./desconectar-mercado-livre";

describe("DesconectarMercadoLivre", () => {
  it("não desconecta ao clicar em Desconectar: pede confirmação e foca Cancelar", () => {
    const action = vi.fn(async () => ({ ok: "Mercado Livre desconectado." }));
    render(<DesconectarMercadoLivre action={action} />);

    fireEvent.click(screen.getByRole("button", { name: "Desconectar" }));

    const dialogo = screen.getByRole("dialog", { name: "Desconectar o Mercado Livre?" });
    expect(dialogo).toHaveAttribute("aria-modal", "true");
    expect(dialogo).toHaveTextContent("Os anúncios importados continuam no Pilar");
    expect(dialogo).toHaveTextContent("Dá para conectar de novo depois");
    expect(screen.getByRole("button", { name: "Cancelar" })).toHaveFocus();
    expect(screen.getAllByRole("button", { name: "Desconectar" }).length).toBeGreaterThan(1);
    expect(action).not.toHaveBeenCalled();
  });

  it("cancela e mantém a conta, devolvendo o foco ao botão Desconectar", () => {
    const action = vi.fn(async () => ({ ok: "Mercado Livre desconectado." }));
    render(<DesconectarMercadoLivre action={action} />);

    fireEvent.click(screen.getByRole("button", { name: "Desconectar" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desconectar" })).toHaveFocus();
    expect(action).not.toHaveBeenCalled();
  });

  it("fecha a confirmação com Escape, sem desconectar", () => {
    const action = vi.fn(async () => ({ ok: "Mercado Livre desconectado." }));
    render(<DesconectarMercadoLivre action={action} />);

    fireEvent.click(screen.getByRole("button", { name: "Desconectar" }));
    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(action).not.toHaveBeenCalled();
  });

  it("só chama a action depois de confirmar no diálogo", async () => {
    const action = vi.fn(async () => ({ ok: "Mercado Livre desconectado." }));
    render(<DesconectarMercadoLivre action={action} />);

    fireEvent.click(screen.getByRole("button", { name: "Desconectar" }));
    const botoes = screen.getAllByRole("button", { name: "Desconectar" });
    fireEvent.click(botoes[botoes.length - 1]);

    expect(action).toHaveBeenCalledTimes(1);
  });
});
