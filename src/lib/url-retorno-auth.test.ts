import { afterEach, describe, expect, it, vi } from "vitest";
import { urlRetornoAuth } from "./url-retorno-auth";

describe("urlRetornoAuth", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("no Preview usa VERCEL_BRANCH_URL", () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("VERCEL_BRANCH_URL", "pilar-app-git-login-preview.vercel.app");
    vi.stubEnv("VERCEL_URL", "pilar-app-abc123.vercel.app");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://pilar-app.vercel.app");

    expect(urlRetornoAuth()).toBe(
      "https://pilar-app-git-login-preview.vercel.app/auth/callback",
    );
  });

  it("no Preview sem VERCEL_BRANCH_URL usa VERCEL_URL", () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("VERCEL_BRANCH_URL", "");
    vi.stubEnv("VERCEL_URL", "pilar-app-abc123.vercel.app");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://pilar-app.vercel.app");

    expect(urlRetornoAuth()).toBe("https://pilar-app-abc123.vercel.app/auth/callback");
  });

  it("em produção usa NEXT_PUBLIC_SITE_URL", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("VERCEL_BRANCH_URL", "pilar-app-git-login-preview.vercel.app");
    vi.stubEnv("VERCEL_URL", "pilar-app-abc123.vercel.app");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://pilar-app.vercel.app");

    expect(urlRetornoAuth()).toBe("https://pilar-app.vercel.app/auth/callback");
  });

  it("no ambiente local usa NEXT_PUBLIC_SITE_URL", () => {
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("VERCEL_BRANCH_URL", "");
    vi.stubEnv("VERCEL_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");

    expect(urlRetornoAuth()).toBe("http://localhost:3000/auth/callback");
  });
});
