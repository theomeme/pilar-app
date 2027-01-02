import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const createClienteLogin = vi.fn();
const exchangeCodeForSession = vi.fn();
const cookieStore = { set: vi.fn(), get: vi.fn() };

vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));
vi.mock("@/lib/supabase/server", () => ({ createClienteLogin: () => createClienteLogin() }));

function pedido(url: string, cookie?: string) {
  const headers = new Headers();
  if (cookie) headers.set("cookie", cookie);
  return new NextRequest(url, { headers });
}

describe("callback do login", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createClienteLogin.mockResolvedValue({
      exchangeCodeForSession,
    });
  });

  it("confirma o acesso quando a troca do código funciona", async () => {
    exchangeCodeForSession.mockResolvedValue({ error: null });
    const { GET } = await import("./route");

    const resposta = await GET(
      pedido(
        "http://localhost:3000/auth/callback?code=abc",
        "sb-localhost-auth-token-code-verifier=verificador",
      ),
    );

    expect(resposta.status).toBe(307);
    expect(resposta.headers.get("location")).toBe("http://localhost:3000/acesso-confirmado");
    expect(exchangeCodeForSession).toHaveBeenCalledWith("abc");
    expect(cookieStore.set).toHaveBeenCalledWith(
      "pilar_email_login",
      "",
      expect.objectContaining({ maxAge: 0 }),
    );
  });

  it("devolve a aba autenticada à pendência guardada no pedido de link", async () => {
    const destino = "/pecas/11111111-1111-1111-1111-111111111111?pausa=22222222-2222-2222-2222-222222222222";
    exchangeCodeForSession.mockResolvedValue({ error: null });
    const { GET } = await import("./route");
    const resposta = await GET(pedido("http://localhost:3000/auth/callback?code=abc",
      `sb-localhost-auth-token-code-verifier=verificador; pilar_destino_pausa=${encodeURIComponent(destino)}`));

    expect(resposta.headers.get("location")).toBe(`http://localhost:3000${destino}`);
  });

  it("pede o mesmo navegador quando o callback chega sem verificador PKCE", async () => {
    const { GET } = await import("./route");

    const resposta = await GET(pedido("http://localhost:3000/auth/callback?code=abc"));

    expect(resposta.headers.get("location")).toBe("http://localhost:3000/login?erro=navegador");
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it("pede o mesmo navegador quando a troca falha por falta do verificador", async () => {
    exchangeCodeForSession.mockResolvedValue({
      error: { message: "invalid request: both auth code and code verifier should be non-empty" },
    });
    const { GET } = await import("./route");

    const resposta = await GET(
      pedido(
        "http://localhost:3000/auth/callback?code=abc",
        "sb-localhost-auth-token-code-verifier=verificador",
      ),
    );

    expect(resposta.headers.get("location")).toBe("http://localhost:3000/login?erro=navegador");
  });

  it("avisa que o link expirou ou já foi usado", async () => {
    exchangeCodeForSession.mockResolvedValue({
      error: { code: "otp_expired", message: "Email link is invalid or has expired" },
    });
    const { GET } = await import("./route");

    const resposta = await GET(
      pedido(
        "http://localhost:3000/auth/callback?code=abc",
        "sb-localhost-auth-token-code-verifier=verificador",
      ),
    );

    expect(resposta.headers.get("location")).toBe("http://localhost:3000/login?erro=link");
  });

  it("trata flow_state_not_found como link já usado", async () => {
    exchangeCodeForSession.mockResolvedValue({
      error: { code: "flow_state_not_found", message: "Flow state not found" },
    });
    const { GET } = await import("./route");

    const resposta = await GET(
      pedido(
        "http://localhost:3000/auth/callback?code=usado",
        "sb-localhost-auth-token-code-verifier=verificador",
      ),
    );

    expect(resposta.headers.get("location")).toBe("http://localhost:3000/login?erro=link");
  });

  it("não manda falha de callback para a mensagem de envio", async () => {
    const { GET } = await import("./route");
    const resposta = await GET(
      pedido("http://localhost:3000/auth/callback?error=access_denied&error_code=otp_expired"),
    );

    expect(resposta.headers.get("location")).toBe("http://localhost:3000/login?erro=link");
    expect(resposta.headers.get("location")).not.toContain("erro=envio");
  });
});
