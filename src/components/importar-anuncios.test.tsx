import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ImportarAnuncios } from "./importar-anuncios";

describe("ImportarAnuncios", () => {
  it("mostra quantos anúncios entraram e quantos foram atualizados", async () => {
    const action = vi.fn(async () => ({ ok: "2 anúncios entraram e 0 foram atualizados." }));
    render(<ImportarAnuncios action={action} />);

    fireEvent.click(screen.getByRole("button", { name: "Importar anúncios" }));
    const dialogo = screen.getByRole("dialog", { name: "Importar anúncios" });
    expect(action).not.toHaveBeenCalled();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Importar anúncios" }));

    await waitFor(() => {
      expect(screen.getByText("2 anúncios entraram e 0 foram atualizados.")).toBeInTheDocument();
    });
    expect(action).toHaveBeenCalledTimes(1);
  });

  it("mostra mensagem curta quando a importação falha", async () => {
    const action = vi.fn(async () => ({
      erro: "Não foi possível importar os anúncios. Tente de novo.",
    }));
    render(<ImportarAnuncios action={action} />);

    fireEvent.click(screen.getByRole("button", { name: "Importar anúncios" }));
    const dialogo = screen.getByRole("dialog", { name: "Importar anúncios" });
    expect(action).not.toHaveBeenCalled();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Importar anúncios" }));

    await waitFor(() => {
      expect(
        screen.getByText("Não foi possível importar os anúncios. Tente de novo."),
      ).toBeInTheDocument();
    });
  });
});
