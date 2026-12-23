import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COOKIE_EMAIL_LOGIN, COOKIE_REENVIO_LOGIN } from "@/lib/login";

const redirect = vi.fn((url: string) => {
  throw new Error(`REDIRECT:${url}`);
});
const revalidatePath = vi.fn();
const signInWithOtp = vi.fn(
  async (): Promise<{ error: { code?: string; status?: number; message?: string } | null }> => ({
    error: null,
  }),
);
const createClient = vi.fn(async () => ({
  auth: { signInWithOtp },
}));
const cookieStore = {
  get: vi.fn(),
  set: vi.fn(),
};

vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url) }));
vi.mock("next/cache", () => ({ revalidatePath: (...args: unknown[]) => revalidatePath(...args) }));
vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));
vi.mock("@/lib/supabase/server", () => ({ createClient: () => createClient() }));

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
});
