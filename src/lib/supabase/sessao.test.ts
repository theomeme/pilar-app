// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Opcoes = { httpOnly?: boolean; secure?: boolean };

const gravar = vi.fn<(nome: string, valor: string, opcoes: Opcoes) => void>();
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [], set: gravar }) }));

const COOKIE = "sb-pilar-auth-token";
const sessao = {
  access_token: "novo",
  refresh_token: "novo",
  token_type: "bearer",
  expires_in: 3600,
  user: { id: "user-1" },
};

describe("cookie de sessão", () => {
  beforeEach(() => {
    vi.resetModules();
    gravar.mockClear();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://pilar.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubGlobal("fetch", vi.fn(async (url: string | URL) =>
      Response.json(String(url).endsWith("/user") ? sessao.user : sessao)));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  async function entrar() {
    const { createClient } = await import("./server");
    const supabase = await createClient();
    await supabase.auth.verifyOtp({ email: "ana@pilar.test", token: "123456", type: "email" });
    return gravar.mock.calls.find(([nome]) => nome === COOKIE)?.[2];
  }

  it("ao entrar, fica fora do alcance de scripts da página e só viaja por HTTPS", async () => {
    expect(await entrar()).toMatchObject({ httpOnly: true, secure: true });
  });

  it("no desenvolvimento, funciona em http://localhost", async () => {
    vi.stubEnv("NODE_ENV", "development");

    expect(await entrar()).toMatchObject({ httpOnly: true, secure: false });
  });

  it("continua protegido quando o middleware renova a sessão", async () => {
    const vencida = Buffer.from(JSON.stringify({ ...sessao, access_token: "vencido", expires_at: 1 })).toString("base64url");
    const { updateSession } = await import("./middleware");

    const resposta = await updateSession(
      new NextRequest("https://pilar.test/painel", { headers: { cookie: `${COOKIE}=base64-${vencida}` } }),
    );

    expect(resposta.status).toBe(200);
    expect(resposta.cookies.get(COOKIE)).toMatchObject({ httpOnly: true, secure: true });
  });
});

describe("quem entra sem sessão", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://pilar.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  async function semSessao(caminho: string) {
    const { updateSession } = await import("./middleware");
    return (await updateSession(new NextRequest(`https://pilar.test${caminho}`, { method: "POST" }))).headers.get("location");
  }

  // O Mercado Livre espera 500 ms pela resposta, então o caminho até a rota não pode consultar nada.
  it.each([
    "/api/sincronizacao/processar",
    "/api/integracoes/mercadolivre/notificacoes",
  ])("%s passa sem consulta nenhuma: quem confere a chamada é a rota", async (caminho) => {
    const rede = vi.fn();
    vi.stubGlobal("fetch", rede);

    expect(await semSessao(caminho)).toBeNull();
    expect(rede).not.toHaveBeenCalled();
  });

  it("leva uma pendência interna ao login quando a sessão expirou", async () => {
    const caminho = "/pecas/11111111-1111-1111-1111-111111111111?pausa=22222222-2222-2222-2222-222222222222";
    const local = await semSessao(`${caminho}&next=https://outro.test`);
    expect(local).toBe(`https://pilar.test/login?voltar=${encodeURIComponent(caminho)}`);
  });

  it.each([
    "/api/sincronizacao/processar/outra",
    "/api/sincronizacao/processar2",
    "/api/sincronizacao",
    "/api/integracoes/mercadolivre/conectar",
    "/api/integracoes/mercadolivre/notificacoes/outra",
    "/api/integracoes/mercadolivre/notificacoes2",
    "/api/integracoes/mercadolivre",
    "/canais",
  ])("%s continua pedindo login", async (caminho) => {
    expect(await semSessao(caminho)).toBe("https://pilar.test/login");
  });
});
