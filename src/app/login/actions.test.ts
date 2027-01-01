import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  COOKIE_EMAIL_LOGIN,
  COOKIE_REENVIO_LOGIN,
  MENSAGEM_CODIGO_ERRADO,
  MENSAGEM_CODIGO_FALHA,
  MENSAGEM_CODIGO_FORMATO,
  MENSAGEM_CODIGO_INDISPONIVEL,
  MENSAGEM_CODIGO_RECUSADO,
  MENSAGEM_CODIGO_TENTATIVAS,
  MENSAGEM_CODIGO_VENCIDO,
  MENSAGEM_EMAIL_VAZIO,
} from "@/lib/login";

const redirect = vi.fn((url: string) => {
  throw new Error(`REDIRECT:${url}`);
});
const revalidatePath = vi.fn();
const signInWithOtp = vi.fn(
  async (): Promise<{ error: { code?: string; status?: number; message?: string } | null }> => ({
    error: null,
  }),
);
const verifyOtp = vi.fn(
  async (): Promise<{ error: { code?: string; status?: number; message?: string } | null }> => ({
    error: null,
  }),
);
const createClienteLogin = vi.fn(async () => ({
  signInWithOtp,
  verifyOtp,
}));
const cookieStore = {
  get: vi.fn(),
  set: vi.fn(),
};

vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url) }));
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));
vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));
vi.mock("@/lib/supabase/server", () => ({ createClienteLogin: () => createClienteLogin() }));

function formEmail(email: string) {
  const data = new FormData();
  data.set("email", email);
  return data;
}

describe("enviarLink", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cookieStore.get.mockReturnValue(undefined);
    signInWithOtp.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("no Preview pede o link com retorno para a URL da branch", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("VERCEL_BRANCH_URL", "pilar-app-git-login-preview.vercel.app");
    vi.stubEnv("VERCEL_URL", "pilar-app-abc123.vercel.app");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://pilar-app.vercel.app");

    const { enviarLink } = await import("./actions");
    await expect(enviarLink(formEmail("vendedor@pilar.test"))).rejects.toThrow(
      "REDIRECT:/login?enviado=1",
    );

    expect(signInWithOtp).toHaveBeenCalledWith({
      email: "vendedor@pilar.test",
      options: {
        emailRedirectTo: "https://pilar-app-git-login-preview.vercel.app/auth/callback",
      },
    });
    expect(cookieStore.set).toHaveBeenCalledWith(
      COOKIE_EMAIL_LOGIN,
      "vendedor@pilar.test",
      expect.objectContaining({ httpOnly: true }),
    );
  });

  it("em produção pede o link com retorno para NEXT_PUBLIC_SITE_URL", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://pilar-app.vercel.app");

    const { enviarLink } = await import("./actions");
    await expect(enviarLink(formEmail("vendedor@pilar.test"))).rejects.toThrow(
      "REDIRECT:/login?enviado=1",
    );

    expect(signInWithOtp).toHaveBeenCalledWith({
      email: "vendedor@pilar.test",
      options: {
        emailRedirectTo: "https://pilar-app.vercel.app/auth/callback",
      },
    });
  });

  it("trata a espera de 60 segundos como link enviado", async () => {
    signInWithOtp.mockResolvedValue({
      error: {
        code: "over_email_send_rate_limit",
        status: 429,
        message: "For security purposes, you can only request this after 57 seconds",
      },
    });

    const { enviarLink } = await import("./actions");
    await expect(enviarLink(formEmail("vendedor@pilar.test"))).rejects.toThrow(
      "REDIRECT:/login?enviado=1",
    );
    expect(cookieStore.set).toHaveBeenCalledWith(
      COOKIE_EMAIL_LOGIN,
      "vendedor@pilar.test",
      expect.objectContaining({ httpOnly: true }),
    );
    expect(cookieStore.set).toHaveBeenCalledWith(
      COOKIE_REENVIO_LOGIN,
      expect.any(String),
      expect.objectContaining({ httpOnly: true }),
    );
  });

  it("mostra o limite por hora quando o Auth recusa o envio", async () => {
    signInWithOtp.mockResolvedValue({
      error: {
        code: "over_email_send_rate_limit",
        status: 429,
        message: "email rate limit exceeded",
      },
    });

    const { enviarLink } = await import("./actions");
    await expect(enviarLink(formEmail("vendedor@pilar.test"))).rejects.toThrow(
      "REDIRECT:/login?erro=limite",
    );
    expect(cookieStore.set).not.toHaveBeenCalled();
  });

  it("mostra falha genérica em outro erro de envio", async () => {
    signInWithOtp.mockResolvedValue({
      error: {
        code: "unexpected_failure",
        status: 500,
        message: "Error sending magic link email",
      },
    });

    const { enviarLink } = await import("./actions");
    await expect(enviarLink(formEmail("vendedor@pilar.test"))).rejects.toThrow(
      "REDIRECT:/login?erro=envio",
    );
  });

  it("não coloca o e-mail na URL de confirmação", async () => {
    const { enviarLink } = await import("./actions");
    await expect(enviarLink(formEmail("vendedor@pilar.test"))).rejects.toThrow(
      "REDIRECT:/login?enviado=1",
    );
    expect(redirect.mock.calls[0]?.[0]).not.toContain("vendedor@pilar.test");
    expect(redirect.mock.calls[0]?.[0]).not.toContain("@");
  });

  it("reenvia o link mesmo com o código desligado", async () => {
    vi.stubEnv("LOGIN_COM_CODIGO", "");
    cookieStore.get.mockImplementation((nome: string) => {
      if (nome === COOKIE_EMAIL_LOGIN) return { value: "vendedor@pilar.test" };
      return undefined;
    });

    const { enviarLink } = await import("./actions");
    await expect(enviarLink(new FormData())).rejects.toThrow("REDIRECT:/login?enviado=1");

    expect(signInWithOtp).toHaveBeenCalledWith({
      email: "vendedor@pilar.test",
      options: {
        emailRedirectTo: expect.stringContaining("/auth/callback"),
      },
    });
  });
});

describe("entrarComCodigo", () => {
  const recusado = {
    error: { code: "otp_expired", status: 403, message: "Token has expired or is invalid" },
  };

  function formCodigo(codigo: string, enviadoEm?: number, email = "vendedor@pilar.test") {
    const data = formEmail(email);
    data.set("codigo", codigo);
    if (enviadoEm !== undefined) data.set("enviado_em", String(enviadoEm));
    return data;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    verifyOtp.mockResolvedValue({ error: null });
    vi.stubEnv("LOGIN_COM_CODIGO", "1");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("não chama o Supabase quando o código está desligado", async () => {
    vi.stubEnv("LOGIN_COM_CODIGO", "");
    const { entrarComCodigo } = await import("./actions");

    expect(await entrarComCodigo(undefined, formCodigo("123456"))).toEqual({
      erro: MENSAGEM_CODIGO_INDISPONIVEL,
    });
    expect(createClienteLogin).not.toHaveBeenCalled();
    expect(verifyOtp).not.toHaveBeenCalled();
  });

  it("entra no painel e esquece o e-mail, mesmo sem cookie do pedido", async () => {
    const { entrarComCodigo } = await import("./actions");
    await expect(entrarComCodigo(undefined, formCodigo("123 456"))).rejects.toThrow(
      "REDIRECT:/painel",
    );

    expect(verifyOtp).toHaveBeenCalledWith({
      email: "vendedor@pilar.test",
      token: "123456",
      type: "email",
    });
    for (const nome of [COOKIE_EMAIL_LOGIN, COOKIE_REENVIO_LOGIN]) {
      expect(cookieStore.set).toHaveBeenCalledWith(nome, "", expect.objectContaining({ maxAge: 0 }));
    }
  });

  it.each([
    ["errado", Date.now() - 5 * 60 * 1000, MENSAGEM_CODIGO_ERRADO],
    ["vencido", Date.now() - 61 * 60 * 1000, MENSAGEM_CODIGO_VENCIDO],
    ["recusado em outro navegador", undefined, MENSAGEM_CODIGO_RECUSADO],
  ])("código %s mantém a pessoa na tela com a mensagem certa", async (_caso, enviadoEm, erro) => {
    verifyOtp.mockResolvedValue(recusado);
    const { entrarComCodigo } = await import("./actions");

    expect(await entrarComCodigo(undefined, formCodigo("000000", enviadoEm))).toEqual({ erro });
    expect(redirect).not.toHaveBeenCalled();
    expect(signInWithOtp).not.toHaveBeenCalled();
    expect(cookieStore.set).not.toHaveBeenCalled();
  });

  it("explica o limite de tentativas", async () => {
    verifyOtp.mockResolvedValue({
      error: {
        code: "over_request_rate_limit",
        status: 429,
        message: "Request rate limit reached",
      },
    });
    const { entrarComCodigo } = await import("./actions");
    expect(await entrarComCodigo(undefined, formCodigo("123456", Date.now()))).toEqual({
      erro: MENSAGEM_CODIGO_TENTATIVAS,
    });
  });

  it("não culpa o código quando o Supabase falha", async () => {
    verifyOtp.mockResolvedValue({ error: { status: 503, message: "upstream" } });
    const { entrarComCodigo } = await import("./actions");
    expect(await entrarComCodigo(undefined, formCodigo("123456", Date.now()))).toEqual({
      erro: MENSAGEM_CODIGO_FALHA,
    });
  });

  it("não gasta uma verificação com código incompleto ou sem e-mail", async () => {
    const { entrarComCodigo } = await import("./actions");
    expect(await entrarComCodigo(undefined, formCodigo("12345"))).toEqual({
      erro: MENSAGEM_CODIGO_FORMATO,
    });
    expect(await entrarComCodigo(undefined, formCodigo("123456", undefined, ""))).toEqual({
      erro: MENSAGEM_EMAIL_VAZIO,
    });
    expect(verifyOtp).not.toHaveBeenCalled();
  });
});
