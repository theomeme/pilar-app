import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MENSAGEM_FALHA_ENVIO,
  MENSAGEM_LIMITE_HORA,
  MENSAGEM_LINK_EXPIRADO,
  MENSAGEM_OUTRO_NAVEGADOR,
} from "@/lib/login";

const cookieStore = {
  get: vi.fn(),
};
const getUser = vi.fn();
const redirect = vi.fn((url: string) => {
  throw new Error(`REDIRECT:${url}`);
});

vi.mock("next/navigation", () => ({
  redirect: (url: string) => redirect(url),
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser } }) }));
vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));
vi.mock("./actions", () => ({
  entrarComCodigo: vi.fn(async () => undefined),
  enviarLink: vi.fn(async () => undefined),
  usarOutroEmail: vi.fn(async () => undefined),
}));

async function renderLogin(params: { enviado?: string; codigo?: string; erro?: string } = {}) {
  const { default: LoginPage } = await import("./page");
  render(await LoginPage({ searchParams: Promise.resolve(params) }));
}

function cookieConfirmacao() {
  cookieStore.get.mockImplementation((nome: string) => {
    if (nome === "pilar_email_login") return { value: "vendedor@pilar.test" };
    if (nome === "pilar_login_reenvio_em") return { value: String(Date.now()) };
    return undefined;
  });
}

describe("Login", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cookieStore.get.mockReturnValue(undefined);
    getUser.mockResolvedValue({ data: { user: null } });
    vi.stubEnv("LOGIN_COM_CODIGO", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("leva ao painel quem já entrou, mesmo na tela Confira seu e-mail", async () => {
    getUser.mockResolvedValue({ data: { user: { id: "vendedor-1" } } });

    await expect(renderLogin({ enviado: "1" })).rejects.toThrow("REDIRECT:/painel");
  });

  it("mostra o formulário para pedir o link", async () => {
    await renderLogin();

    expect(screen.getByLabelText("E-mail")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Receber link de acesso" })).toBeEnabled();
  });

  it("com o código desligado, a confirmação pede o link no mesmo navegador e mantém o reenvio", async () => {
    cookieConfirmacao();

    await renderLogin({ enviado: "1" });

    expect(
      screen.getByText(
        "Enviamos um link de acesso para vendedor@pilar.test. Abra o link neste mesmo navegador.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Código")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Reenviar link/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Usar outro e-mail" })).toBeInTheDocument();
    expect(screen.queryByLabelText("E-mail")).not.toBeInTheDocument();
  });

  it("com o código desligado, não oferece Já tenho um código", async () => {
    await renderLogin();
    expect(screen.queryByRole("link", { name: "Já tenho um código" })).not.toBeInTheDocument();
  });

  it("com o código desligado, /login?codigo=1 volta para o login", async () => {
    await expect(renderLogin({ codigo: "1" })).rejects.toThrow("REDIRECT:/login");
  });

  it("não mostra e-mail nenhum na confirmação depois que o cookie foi apagado", async () => {
    await renderLogin({ enviado: "1" });
    expect(screen.queryByText(/Enviamos um link de acesso/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Receber link de acesso" })).toBeInTheDocument();
  });

  it("mostra o limite por hora em português", async () => {
    await renderLogin({ erro: "limite" });
    expect(screen.getByText(MENSAGEM_LIMITE_HORA)).toBeInTheDocument();
    expect(screen.queryByText(/rate limit/i)).not.toBeInTheDocument();
  });

  it("mostra a falha genérica de envio", async () => {
    await renderLogin({ erro: "envio" });
    expect(screen.getByText(MENSAGEM_FALHA_ENVIO)).toBeInTheDocument();
  });

  it("mostra o aviso de outro navegador e o formulário para pedir um novo link", async () => {
    await renderLogin({ erro: "navegador" });
    expect(
      screen.getByText(
        "Esse link foi aberto em outro navegador ou aparelho e não vale mais. Peça um novo link abaixo e abra no mesmo navegador em que você pediu.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(MENSAGEM_OUTRO_NAVEGADOR)).toBeInTheDocument();
    expect(screen.queryByText(MENSAGEM_FALHA_ENVIO)).not.toBeInTheDocument();
    expect(screen.getByLabelText("E-mail")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Receber link de acesso" })).toBeEnabled();
    expect(screen.queryByRole("link", { name: "Já tenho um código" })).not.toBeInTheDocument();
  });

  it("mostra o aviso de link expirado ou já usado", async () => {
    await renderLogin({ erro: "link" });
    expect(screen.getByText(MENSAGEM_LINK_EXPIRADO)).toBeInTheDocument();
  });

  it("não ecoa código técnico vindo da URL", async () => {
    await renderLogin({ erro: "over_email_send_rate_limit" });
    expect(screen.getByText(MENSAGEM_FALHA_ENVIO)).toBeInTheDocument();
    expect(screen.queryByText(/over_email_send_rate_limit/)).not.toBeInTheDocument();
  });
});

describe("Login com código ligado", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cookieStore.get.mockReturnValue(undefined);
    getUser.mockResolvedValue({ data: { user: null } });
    vi.stubEnv("LOGIN_COM_CODIGO", "1");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("mostra o e-mail na confirmação e as ações de reenvio", async () => {
    cookieConfirmacao();

    await renderLogin({ enviado: "1" });

    expect(
      screen.getByText(
        "Enviamos um link de acesso para vendedor@pilar.test. Abra o link neste mesmo navegador ou digite o código.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Reenviar link/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Usar outro e-mail" })).toBeInTheDocument();
    expect(screen.queryByLabelText("E-mail")).not.toBeInTheDocument();
  });

  it("aceita o código na confirmação, sem pedir o e-mail de novo", async () => {
    cookieConfirmacao();

    await renderLogin({ enviado: "1" });

    const codigo = screen.getByLabelText("Código");
    expect(codigo).toHaveAttribute("inputmode", "numeric");
    expect(codigo).toHaveAttribute("autocomplete", "one-time-code");
    expect(screen.getByRole("button", { name: "Entrar" })).toBeEnabled();
    expect(screen.getByText("O código funciona em qualquer navegador ou aparelho.")).toBeInTheDocument();
    expect(screen.queryByText(/Se o e-mail não trouxer um código/)).not.toBeInTheDocument();
  });

  it("oferece o código a quem pediu o acesso em outro aparelho", async () => {
    await renderLogin();
    expect(screen.getByRole("link", { name: "Já tenho um código" })).toHaveAttribute(
      "href",
      "/login?codigo=1",
    );
  });

  it("com o código ligado, o aviso de outro navegador continua pedindo um novo link", async () => {
    await renderLogin({ erro: "navegador" });
    expect(screen.getByText(MENSAGEM_OUTRO_NAVEGADOR)).toBeInTheDocument();
    expect(screen.queryByText(/use o código/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText("E-mail")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Receber link de acesso" })).toBeEnabled();
  });

  it("pede e-mail e código quando este navegador não fez o pedido", async () => {
    await renderLogin({ codigo: "1" });
    expect(screen.getByLabelText("E-mail")).toBeInTheDocument();
    expect(screen.getByLabelText("Código")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Receber link de acesso" })).not.toBeInTheDocument();
  });
});
