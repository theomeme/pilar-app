import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DesconectarMercadoLivre } from "./desconectar-mercado-livre";

describe("DesconectarMercadoLivre", () => {
  it("não desconecta ao clicar em Desconectar: pede confirmação e foca Cancelar", () => {
    const action = vi.fn(async () => ({ ok: "Mercado Livre desconectado." }));
    render(<DesconectarMercadoLivre action={action} sincronizando={false} />);

    fireEvent.click(screen.getByRole("button", { name: "Desconectar conta" }));

    const dialogo = screen.getByRole("dialog", { name: "Desconectar o Mercado Livre?" });
    expect(dialogo).toHaveAttribute("aria-modal", "true");
    expect(dialogo).toHaveTextContent("Os anúncios importados continuam no Pilar");
    expect(dialogo).toHaveTextContent("Dá para conectar de novo depois");
    expect(screen.getByRole("button", { name: "Cancelar" })).toHaveFocus();
    expect(within(dialogo).getByRole("button", { name: "Desconectar" })).toBeInTheDocument();
    expect(action).not.toHaveBeenCalled();
  });

  it("cancela e mantém a conta, devolvendo o foco ao botão Desconectar", () => {
    const action = vi.fn(async () => ({ ok: "Mercado Livre desconectado." }));
    render(<DesconectarMercadoLivre action={action} sincronizando={false} />);

    fireEvent.click(screen.getByRole("button", { name: "Desconectar conta" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desconectar conta" })).toHaveFocus();
    expect(action).not.toHaveBeenCalled();
  });

  it("fecha a confirmação com Escape, sem desconectar", () => {
    const action = vi.fn(async () => ({ ok: "Mercado Livre desconectado." }));
    render(<DesconectarMercadoLivre action={action} sincronizando={false} />);

    fireEvent.click(screen.getByRole("button", { name: "Desconectar conta" }));
    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(action).not.toHaveBeenCalled();
  });

  it("só chama a action depois de confirmar no diálogo", async () => {
    const action = vi.fn(async () => ({ ok: "Mercado Livre desconectado." }));
    render(<DesconectarMercadoLivre action={action} sincronizando={false} />);

    fireEvent.click(screen.getByRole("button", { name: "Desconectar conta" }));
    const dialogo = screen.getByRole("dialog", { name: "Desconectar o Mercado Livre?" });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Desconectar" }));

    expect(action).toHaveBeenCalledTimes(1);
  });

  it("com a sincronização ligada, avisa que ela para", () => {
    render(<DesconectarMercadoLivre action={vi.fn()} sincronizando />);

    fireEvent.click(screen.getByRole("button", { name: "Desconectar conta" }));

    expect(screen.getByRole("dialog")).toHaveTextContent("mas a baixa automática para de funcionar.");
  });
});
