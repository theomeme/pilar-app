import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { avisarConfirmacao } from "@/lib/aba-login";
import { ConfirmacaoLogin } from "./confirmacao-login";

const router = { replace: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));

describe("ConfirmacaoLogin", () => {
  afterEach(() => {
    vi.useRealTimers();
    router.replace.mockClear();
  });

  it("mantém Reenviar link desabilitado e mostra quanto falta", () => {
    vi.useFakeTimers();
    render(
      <ConfirmacaoLogin
        email="vendedor@pilar.test"
        enviadoEm={1}
        entrar={vi.fn(async () => undefined)}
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
        enviadoEm={1}
        entrar={vi.fn(async () => undefined)}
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
        enviadoEm={1}
        entrar={vi.fn(async () => undefined)}
        segundosIniciais={0}
        reenviar={vi.fn(async () => undefined)}
        usarOutroEmail={usarOutroEmail}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Usar outro e-mail" }));
    expect(usarOutroEmail).toHaveBeenCalledTimes(1);
  });

  it("descarta o código e o erro antigos quando sai outro e-mail", async () => {
    const entrar = vi.fn(async () => ({ erro: "Esse código venceu." }));
    const tela = (enviadoEm: number) => (
      <ConfirmacaoLogin
        email="vendedor@pilar.test"
        enviadoEm={enviadoEm}
        comCodigo
        entrar={entrar}
        segundosIniciais={0}
        reenviar={vi.fn(async () => undefined)}
        usarOutroEmail={vi.fn(async () => undefined)}
      />
    );
    const { rerender } = render(tela(1));

    fireEvent.change(screen.getByLabelText("Código"), { target: { value: "111111" } });
    fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Esse código venceu.");

    rerender(tela(2));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Código")).toHaveValue("");
  });

  it("entra no painel quando o acesso é confirmado em outra aba", async () => {
    render(
      <ConfirmacaoLogin
        email="vendedor@pilar.test"
        enviadoEm={1}
        entrar={vi.fn(async () => undefined)}
        segundosIniciais={60}
        reenviar={vi.fn(async () => undefined)}
        usarOutroEmail={vi.fn(async () => undefined)}
      />,
    );
    expect(router.replace).not.toHaveBeenCalled();

    expect(await avisarConfirmacao()).toBe(true);

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/painel"));
  });

  it("para de esperar a confirmação depois que sai da tela", async () => {
    const { unmount } = render(
      <ConfirmacaoLogin
        email="vendedor@pilar.test"
        enviadoEm={1}
        entrar={vi.fn(async () => undefined)}
        segundosIniciais={60}
        reenviar={vi.fn(async () => undefined)}
        usarOutroEmail={vi.fn(async () => undefined)}
      />,
    );
    unmount();

    expect(await avisarConfirmacao()).toBe(false);
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("sem código, esconde o campo e ainda deixa reenviar o link", async () => {
    const reenviar = vi.fn(async () => undefined);
    render(
      <ConfirmacaoLogin
        email="vendedor@pilar.test"
        enviadoEm={1}
        comCodigo={false}
        entrar={vi.fn(async () => undefined)}
        segundosIniciais={0}
        reenviar={reenviar}
        usarOutroEmail={vi.fn(async () => undefined)}
      />,
    );

    expect(
      screen.getByText(
        "Enviamos um link de acesso para vendedor@pilar.test. Abra o link neste mesmo navegador.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Código")).not.toBeInTheDocument();

    const botao = screen.getByRole("button", { name: "Reenviar link" });
    expect(botao).toBeEnabled();
    fireEvent.click(botao);
    await vi.waitFor(() => expect(reenviar).toHaveBeenCalledTimes(1));
  });
});
