import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  desafioPkce,
  ErroMercadoLivre,
  modoSimulado,
  renovarTokens,
  trocarCodigo,
  urlAutorizacao,
} from "./oauth";
import { TOKEN_RENOVADO_SIMULADO, TOKEN_SIMULADO } from "./mock";

describe("OAuth do Mercado Livre", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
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
  });

  it("monta a URL de autorização com PKCE S256 e state", () => {
    const url = new URL(
      urlAutorizacao({ state: "estado-1", code_verifier: "verificador-pkce-de-teste-1234567890" }),
    );

    expect(url.origin + url.pathname).toBe("https://auth.mercadolivre.com.br/authorization");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("client_id")).toBe("cliente-teste");
    expect(url.searchParams.get("state")).toBe("estado-1");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("code_challenge")).toBe(
      desafioPkce("verificador-pkce-de-teste-1234567890"),
    );
    expect(url.searchParams.get("redirect_uri")).toBe(
      "https://pilar-app.vercel.app/api/integracoes/mercadolivre/callback",
    );
  });

  it("troca o código com fetch simulado e lê o refresh token", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        access_token: "acesso-novo",
        refresh_token: "refresh-da-troca",
        expires_in: 21600,
        scope: "offline_access read",
        user_id: 55,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const tokens = await trocarCodigo("codigo-1", "verificador-1");

    expect(tokens.refresh_token).toBe("refresh-da-troca");
    expect(fetchMock).toHaveBeenCalledOnce();
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(String(init.body)).toContain("grant_type=authorization_code");
    expect(String(init.body)).toContain("code_verifier=verificador-1");
    expect(String(init.body)).not.toContain("refresh-da-troca");
  });

  it("renova e lê o refresh token novo", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        access_token: "acesso-renovado",
        refresh_token: "refresh-novo",
        expires_in: 21600,
        user_id: 55,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const tokens = await renovarTokens("refresh-antigo");

    expect(tokens.refresh_token).toBe("refresh-novo");
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(String(init.body)).toContain("grant_type=refresh_token");
    expect(String(init.body)).toContain("refresh_token=refresh-antigo");
  });

  it("propaga invalid_operator_user_id sem incluir token na mensagem", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({ error: "invalid_operator_user_id", message: "colaborador" }, { status: 400 }),
      ),
    );

    await expect(trocarCodigo("codigo-1", "verificador-1")).rejects.toMatchObject({
      codigo: "invalid_operator_user_id",
    });
    await expect(trocarCodigo("codigo-1", "verificador-1")).rejects.toBeInstanceOf(ErroMercadoLivre);
  });

  it("no modo simulado não chama o Mercado Livre", async () => {
    vi.stubEnv("ML_MOCK", "1");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(trocarCodigo("codigo-simulado", "qualquer")).resolves.toEqual(TOKEN_SIMULADO);
    await expect(renovarTokens("token-refresh-simulado")).resolves.toEqual(TOKEN_RENOVADO_SIMULADO);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("ML_MOCK=1 em produção não usa o modo simulado", async () => {
    vi.stubEnv("ML_MOCK", "1");
    vi.stubEnv("VERCEL_ENV", "production");
    const fetchMock = vi.fn(async () =>
      Response.json({
        access_token: "acesso-real",
        refresh_token: "refresh-real",
        expires_in: 21600,
        user_id: 55,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    expect(modoSimulado()).toBe(false);
    await expect(trocarCodigo("codigo-1", "verificador-1")).resolves.toMatchObject({
      refresh_token: "refresh-real",
    });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("ML_MOCK=1 no preview usa o modo simulado", async () => {
    vi.stubEnv("ML_MOCK", "1");
    vi.stubEnv("VERCEL_ENV", "preview");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    expect(modoSimulado()).toBe(true);
    await expect(trocarCodigo("codigo-simulado", "qualquer")).resolves.toEqual(TOKEN_SIMULADO);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("ML_MOCK=1 no ambiente local usa o modo simulado", async () => {
    vi.stubEnv("ML_MOCK", "1");
    vi.stubEnv("VERCEL_ENV", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    expect(modoSimulado()).toBe(true);
    await expect(trocarCodigo("codigo-simulado", "qualquer")).resolves.toEqual(TOKEN_SIMULADO);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
