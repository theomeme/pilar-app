import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COOKIE_OAUTH_ML } from "@/lib/mercado-livre/oauth";

const createClient = vi.fn();

vi.mock("@/lib/supabase/server", () => ({ createClient: () => createClient() }));

function cliente(user: { id: string } | null) {
  return {
    auth: { getUser: vi.fn(async () => ({ data: { user } })) },
  };
}

describe("início da conexão com o Mercado Livre", () => {
  beforeEach(() => {
    vi.stubEnv("ML_CLIENT_ID", "cliente-teste");
    vi.stubEnv(
      "ML_REDIRECT_URI",
      "https://pilar-app.vercel.app/api/integracoes/mercadolivre/callback",
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it("sem login manda para a tela de entrar", async () => {
    createClient.mockResolvedValue(cliente(null));
    const { GET } = await import("./route");

    const resposta = await GET(
      new NextRequest("http://localhost:3000/api/integracoes/mercadolivre/conectar"),
    );

    expect(resposta.headers.get("location")).toContain("/login");
  });

  it("grava state e code_verifier em cookie httpOnly e redireciona com PKCE", async () => {
    vi.stubEnv("ML_MOCK", "");
    createClient.mockResolvedValue(cliente({ id: "user-1" }));
    const { GET } = await import("./route");

    const resposta = await GET(
      new NextRequest("https://pilar-app.vercel.app/api/integracoes/mercadolivre/conectar"),
    );

    const destino = new URL(resposta.headers.get("location")!);
    expect(destino.origin).toBe("https://auth.mercadolivre.com.br");
    expect(destino.searchParams.get("code_challenge_method")).toBe("S256");
    expect(destino.searchParams.get("state")).toBeTruthy();

    const cookie = resposta.cookies.get(COOKIE_OAUTH_ML);
    expect(cookie?.httpOnly).toBe(true);
    expect(cookie?.secure).toBe(true);
    expect(cookie?.sameSite).toBe("lax");
    const pedido = JSON.parse(decodeURIComponent(cookie!.value)) as {
      state: string;
      code_verifier: string;
    };
    expect(pedido.state).toBe(destino.searchParams.get("state"));
    expect(pedido.code_verifier.length).toBeGreaterThan(20);
    expect(resposta.headers.get("location")).not.toContain(pedido.code_verifier);
  });

  it("no modo simulado volta ao callback local com o mesmo state", async () => {
    vi.stubEnv("ML_MOCK", "1");
    createClient.mockResolvedValue(cliente({ id: "user-1" }));
    const { GET } = await import("./route");

    const resposta = await GET(
      new NextRequest("http://localhost:3000/api/integracoes/mercadolivre/conectar"),
    );

    const destino = new URL(resposta.headers.get("location")!);
    expect(destino.pathname).toBe("/api/integracoes/mercadolivre/callback");
    expect(destino.searchParams.get("code")).toBe("codigo-simulado");
    const cookie = resposta.cookies.get(COOKIE_OAUTH_ML);
    const pedido = JSON.parse(decodeURIComponent(cookie!.value)) as { state: string };
    expect(destino.searchParams.get("state")).toBe(pedido.state);
    expect(cookie?.secure).toBe(false);
  });

  it("no preview com ML_MOCK=1 volta ao callback simulado", async () => {
    vi.stubEnv("ML_MOCK", "1");
    vi.stubEnv("VERCEL_ENV", "preview");
    createClient.mockResolvedValue(cliente({ id: "user-1" }));
    const { GET } = await import("./route");

    const resposta = await GET(
      new NextRequest("https://pilar-preview.vercel.app/api/integracoes/mercadolivre/conectar"),
    );

    const destino = new URL(resposta.headers.get("location")!);
    expect(destino.pathname).toBe("/api/integracoes/mercadolivre/callback");
    expect(destino.searchParams.get("code")).toBe("codigo-simulado");
  });

  it("em produção ignora ML_MOCK=1 e manda ao Mercado Livre real", async () => {
    vi.stubEnv("ML_MOCK", "1");
    vi.stubEnv("VERCEL_ENV", "production");
    createClient.mockResolvedValue(cliente({ id: "user-1" }));
    const { GET } = await import("./route");

    const resposta = await GET(
      new NextRequest("https://pilar-app.vercel.app/api/integracoes/mercadolivre/conectar"),
    );

    const destino = new URL(resposta.headers.get("location")!);
    expect(destino.origin).toBe("https://auth.mercadolivre.com.br");
    expect(destino.searchParams.get("code_challenge_method")).toBe("S256");
  });
});
