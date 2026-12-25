import { StrictMode } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { aguardarConfirmacao } from "@/lib/aba-login";
import { ConfirmacaoAcesso } from "./confirmacao-acesso";

const router = { replace: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

describe("ConfirmacaoAcesso", () => {
  beforeEach(() => {
    router.replace.mockClear();
  });

  it("avisa que pode fechar quando a aba do login responde", async () => {
    const pararDeEsperar = aguardarConfirmacao(vi.fn());
    render(
      <StrictMode>
        <ConfirmacaoAcesso />
      </StrictMode>,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Entrando no Pilar…");
    expect(screen.getByRole("link", { name: "Abrir o painel aqui" })).toHaveAttribute("href", "/painel");

    expect(await screen.findByRole("heading", { name: "Você entrou no Pilar" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Sua conta já está aberta na aba em que você pediu o link. Pode fechar esta.",
    );
    expect(screen.getByRole("link", { name: "Abrir o painel aqui" })).toHaveAttribute("href", "/painel");
    expect(router.replace).not.toHaveBeenCalled();
    pararDeEsperar();
  });

  it("abre o painel nesta aba quando nenhuma aba do login responde", async () => {
    render(<ConfirmacaoAcesso />);

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/painel"), { timeout: 2000 });
    expect(screen.queryByText(/Pode fechar esta/)).not.toBeInTheDocument();
  });
});
