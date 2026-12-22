import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const redirect = vi.fn((url: string) => {
  throw new Error(`REDIRECT:${url}`);
});
const signInWithOtp = vi.fn(async () => ({ error: null }));
const createClient = vi.fn(async () => ({
  auth: { signInWithOtp },
}));

vi.mock("next/navigation", () => ({ redirect: (url: string) => redirect(url) }));
vi.mock("@/lib/supabase/server", () => ({ createClient: () => createClient() }));

function formEmail(email: string) {
  const data = new FormData();
  data.set("email", email);
  return data;
}

describe("enviarLink", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
});
