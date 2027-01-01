import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EscolherVendasBaixa } from "./escolher-vendas-baixa";

const ponto = { desde: null, importadaEm: "2026-12-25T17:00:00Z" };

describe("EscolherVendasBaixa", () => {
  it.each([
    [/Desde a importação/, false],
    [/Só a partir de agora/, true],
  ])("abre a janela sem opção marcada e só liga depois da escolha: %s", async (opcao, desdeAgora) => {
    const ligar = vi.fn(async () => ({ ok: "Ligada." }));
    render(<EscolherVendasBaixa ligar={ligar} ponto={ponto} temAnuncios />);

    fireEvent.click(screen.getByRole("button", { name: "Ligar" }));

    expect(screen.getByRole("dialog", { name: "Quais vendas descontar do estoque?" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Desde a importação, em 25\/12\/2026/ })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: /Só a partir de agora/ })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Ligar baixa automática" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancelar" })).toHaveFocus();

    fireEvent.click(screen.getByRole("radio", { name: opcao }));
    fireEvent.click(screen.getByRole("button", { name: "Ligar baixa automática" }));

    await waitFor(() => expect(ligar).toHaveBeenCalledExactlyOnceWith(desdeAgora));
  });

  it("ao religar, a primeira opção parte do ponto já gravado", () => {
    render(<EscolherVendasBaixa ligar={vi.fn()} ponto={{
      desde: "2026-12-29T17:05:00Z",
      importadaEm: "2026-12-25T17:00:00Z",
    }} temAnuncios />);

    fireEvent.click(screen.getByRole("button", { name: "Ligar" }));

    expect(screen.getByText("Desde 29/12/2026, 14:05")).toBeInTheDocument();
    expect(screen.getByText("Desconta as vendas que ficaram pendentes. Escolha se você não ajustou as quantidades à mão.")).toBeInTheDocument();
    expect(screen.queryByText(/Desde a importação/)).not.toBeInTheDocument();
  });

  it("cancelar fecha sem ligar", () => {
    const ligar = vi.fn();
    render(<EscolherVendasBaixa ligar={ligar} ponto={ponto} temAnuncios />);

    fireEvent.click(screen.getByRole("button", { name: "Ligar" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(ligar).not.toHaveBeenCalled();
  });

  it("sem anúncio importado, liga direto desde a importação", async () => {
    const ligar = vi.fn(async () => ({ ok: "Ligada." }));
    render(<EscolherVendasBaixa ligar={ligar} ponto={ponto} temAnuncios={false} />);

    fireEvent.click(screen.getByRole("button", { name: "Ligar" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(ligar).toHaveBeenCalledExactlyOnceWith(false));
  });
});
