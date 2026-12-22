import { randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COOKIE_OAUTH_ML } from "@/lib/mercado-livre/oauth";
import { decifrar } from "@/lib/mercado-livre/cripto";

const createClient = vi.fn();

vi.mock("@/lib/supabase/server", () => ({ createClient: () => createClient() }));

type Linha = Record<string, unknown>;

function clienteCallback(user: { id: string } | null) {
  let linha: Linha | null = null;
  const fetchConta = {
    select: vi.fn(() => fetchConta),
    eq: vi.fn(() => fetchConta),
    maybeSingle: vi.fn(async () => ({ data: linha })),
    insert: vi.fn(async (dados: Linha) => {
      linha = { id: "conta-1", ...dados };
      return { error: null };
    }),
    update: vi.fn((dados: Linha) => {
      linha = { ...(linha ?? {}), ...dados };
      return fetchConta;
    }),
    then: (resolve: (valor: { error: null }) => unknown) =>
      Promise.resolve({ error: null }).then(resolve),
  };

  return {
    get linha() {
      return linha;
    },
    fetchConta,
    client: {
      auth: { getUser: vi.fn(async () => ({ data: { user } })) },
      from: vi.fn(() => fetchConta),
    },
  };
}

function pedido(url: string, cookie?: string) {
  const headers = new Headers();
  if (cookie) headers.set("cookie", `${COOKIE_OAUTH_ML}=${cookie}`);
  return new NextRequest(url, { headers });
}

describe("callback do Mercado Livre", () => {
  beforeEach(() => {
    process.env.ML_TOKEN_KEY = randomBytes(32).toString("base64");
    vi.stubEnv("ML_MOCK", "");
    vi.stubEnv("ML_CLIENT_ID", "cliente-teste");
    vi.stubEnv("ML_CLIENT_SECRET", "segredo-teste");
    vi.stubEnv(
      "ML_REDIRECT_URI",
      "https://pilar-app.vercel.app/api/integracoes/mercadolivre/callback",
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.clearAllMocks();
    delete process.env.ML_TOKEN_KEY;
  });

  it("sem sessão não troca o código", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { client, fetchConta } = clienteCallback(null);
    createClient.mockResolvedValue(client);
    const { GET } = await import("./route");

    const resposta = await GET(
      pedido(
        "http://localhost:3000/api/integracoes/mercadolivre/callback?code=abc&state=estado-1",
        encodeURIComponent(JSON.stringify({ state: "estado-1", code_verifier: "verificador-1" })),
      ),
    );

    expect(resposta.status).toBe(307);
    expect(resposta.headers.get("location")).toContain("/login");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(fetchConta.insert).not.toHaveBeenCalled();
  });

  it("recusa state diferente do cookie e não troca o código", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const { client, fetchConta } = clienteCallback({ id: "user-1" });
    createClient.mockResolvedValue(client);
    const { GET } = await import("./route");

    const resposta = await GET(
      pedido(
        "http://localhost:3000/api/integracoes/mercadolivre/callback?code=abc&state=outro-estado",
        encodeURIComponent(JSON.stringify({ state: "estado-1", code_verifier: "verificador-1" })),
      ),
    );

    expect(resposta.headers.get("location")).toContain("/painel?ml=estado");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(fetchConta.insert).not.toHaveBeenCalled();
  });

  it("troca o código, grava o refresh cifrado e não devolve token", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("/oauth/token")) {
          return Response.json({
            access_token: "acesso-callback",
            refresh_token: "refresh-callback",
            expires_in: 21600,
            scope: "read",
            user_id: 77,
          });
        }
        return Response.json({ id: 77, nickname: "LOJA_TESTE" });
      }),
    );
    const memoria = clienteCallback({ id: "user-1" });
    createClient.mockResolvedValue(memoria.client);
    const { GET } = await import("./route");

    const resposta = await GET(
      pedido(
        "http://localhost:3000/api/integracoes/mercadolivre/callback?code=abc&state=estado-1",
        encodeURIComponent(JSON.stringify({ state: "estado-1", code_verifier: "verificador-1" })),
      ),
    );

    expect(resposta.headers.get("location")).toMatch(/\/painel$/);
    expect(memoria.linha).not.toBeNull();
    expect(decifrar(String(memoria.linha!.refresh_token_cifrado))).toBe("refresh-callback");
    expect(decifrar(String(memoria.linha!.access_token_cifrado))).toBe("acesso-callback");
    const texto = `${resposta.headers.get("location")} ${await resposta.text()}`;
    expect(texto).not.toContain("acesso-callback");
    expect(texto).not.toContain("refresh-callback");
    expect(resposta.cookies.get(COOKIE_OAUTH_ML)?.value ?? "").toBe("");
  });

  it("mostra a mensagem de colaborador quando o Mercado Livre recusa o operador", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ error: "invalid_operator_user_id" }, { status: 400 }),
      ),
    );
    const { client } = clienteCallback({ id: "user-1" });
    createClient.mockResolvedValue(client);
    const { GET } = await import("./route");

    const resposta = await GET(
      pedido(
        "http://localhost:3000/api/integracoes/mercadolivre/callback?code=abc&state=estado-1",
        encodeURIComponent(JSON.stringify({ state: "estado-1", code_verifier: "verificador-1" })),
      ),
    );

    expect(resposta.headers.get("location")).toContain("/painel?ml=operador");
  });

  it("no modo simulado conecta sem chamar o Mercado Livre", async () => {
    vi.stubEnv("ML_MOCK", "1");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const memoria = clienteCallback({ id: "user-1" });
    createClient.mockResolvedValue(memoria.client);
    const { GET } = await import("./route");

    const resposta = await GET(
      pedido(
        "http://localhost:3000/api/integracoes/mercadolivre/callback?code=codigo-simulado&state=estado-1",
        encodeURIComponent(JSON.stringify({ state: "estado-1", code_verifier: "verificador-1" })),
      ),
    );

    expect(fetchMock).not.toHaveBeenCalled();
    expect(resposta.headers.get("location")).toMatch(/\/painel$/);
    expect(memoria.linha?.apelido).toBe("VENDEDOR_SIMULADO");
    expect(JSON.stringify(memoria.linha)).not.toContain("token-acesso-simulado");
  });
});
