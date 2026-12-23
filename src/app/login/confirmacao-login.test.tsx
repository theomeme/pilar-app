import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmacaoLogin } from "./confirmacao-login";

describe("ConfirmacaoLogin", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("mantém Reenviar link desabilitado e mostra quanto falta", () => {
    vi.useFakeTimers();
    render(
      <ConfirmacaoLogin
        email="vendedor@pilar.test"
        segundosIniciais={60}
        reenviar={vi.fn(async () => undefined)}
        usarOutroEmail={vi.fn(async () => undefined)}
      />,
    );

    const botao = screen.getByRole("button", { name: "Reenviar link em 60 s" });
    expect(botao).toBeDisabled();

    act(() => {
      vi.advanceTimersByTime(3000);
    });

    expect(screen.getByRole("button", { name: "Reenviar link em 57 s" })).toBeDisabled();
  });

  it("libera Reenviar link depois da espera", () => {
    vi.useFakeTimers();
    render(
      <ConfirmacaoLogin
        email="vendedor@pilar.test"
        segundosIniciais={2}
        reenviar={vi.fn(async () => undefined)}
        usarOutroEmail={vi.fn(async () => undefined)}
      />,
    );

    act(() => {
      vi.advanceTimersByTime(2000);
    });

    expect(screen.getByRole("button", { name: "Reenviar link" })).toBeEnabled();
  });

  it("volta ao formulário pelo botão Usar outro e-mail", () => {
    const usarOutroEmail = vi.fn(async () => undefined);
    render(
      <ConfirmacaoLogin
        email="vendedor@pilar.test"
        segundosIniciais={0}
        reenviar={vi.fn(async () => undefined)}
        usarOutroEmail={usarOutroEmail}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Usar outro e-mail" }));
    expect(usarOutroEmail).toHaveBeenCalledTimes(1);
  });
});
