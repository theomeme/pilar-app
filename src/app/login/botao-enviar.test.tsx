import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BotaoEnviarLink } from "./botao-enviar";

describe("BotaoEnviarLink", () => {
  it("mostra Enviando... e desabilita o botão enquanto o pedido não volta", async () => {
    let liberar: (() => void) | undefined;
    const action = () =>
      new Promise<void>((resolve) => {
        liberar = resolve;
      });

    render(
      <form action={action}>
        <BotaoEnviarLink />
      </form>,
    );

    const botao = screen.getByRole("button", { name: "Receber link de acesso" });
    botao.click();

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Enviando..." })).toBeDisabled();
    });

    liberar?.();
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Receber link de acesso" })).toBeEnabled();
    });
  });
});
