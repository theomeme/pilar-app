import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import {
  CODIGO_SIMULADO,
  TOKEN_RENOVADO_SIMULADO,
  TOKEN_SIMULADO,
  USUARIO_SIMULADO,
} from "./mock";

export const COOKIE_OAUTH_ML = "conexao_ml";
export const VALIDADE_COOKIE_S = 10 * 60;
export const URL_AUTORIZACAO_ML = "https://auth.mercadolivre.com.br/authorization";
export const URL_TOKEN_ML = "https://api.mercadolibre.com/oauth/token";
export const URL_USUARIO_ML = "https://api.mercadolibre.com/users/me";

// Bem menos que os 30 segundos da reserva de renovação: ela não pode vencer com o pedido em curso.
const TEMPO_LIMITE_TOKEN_MS = 10_000;

export type PedidoOauth = {
  state: string;
  code_verifier: string;
};

export type TokensMl = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  scope?: string;
  user_id: number | string;
};

export class ErroMercadoLivre extends Error {
  readonly codigo: string;

  constructor(codigo: string) {
    super(codigo);
    this.name = "ErroMercadoLivre";
    this.codigo = codigo;
  }
}

export function modoSimulado(): boolean {
  // Em produção o Mercado Livre real vale mesmo se ML_MOCK=1 tiver sido definido por engano.
  return process.env.ML_MOCK === "1" && process.env.VERCEL_ENV !== "production";
}

function base64url(bytes: Buffer): string {
  return bytes.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function aleatorioOauth(): string {
  return base64url(randomBytes(32));
}

export function desafioPkce(codeVerifier: string): string {
  return base64url(createHash("sha256").update(codeVerifier).digest());
}

export function iguaisEmTempoConstante(a: string, b: string): boolean {
  const esquerda = Buffer.from(a);
  const direita = Buffer.from(b);
  if (esquerda.length !== direita.length) return false;
  return timingSafeEqual(esquerda, direita);
}

export function serializarPedidoOauth(pedido: PedidoOauth): string {
  return encodeURIComponent(JSON.stringify(pedido));
}

export function lerPedidoOauth(valor: string | undefined): PedidoOauth | null {
  if (!valor) return null;
  try {
    const json = valor.startsWith("%") ? decodeURIComponent(valor) : valor;
    const lido = JSON.parse(json) as Partial<PedidoOauth>;
    if (typeof lido.state !== "string" || typeof lido.code_verifier !== "string") return null;
    if (!lido.state || !lido.code_verifier) return null;
    return { state: lido.state, code_verifier: lido.code_verifier };
  } catch {
    return null;
  }
}

export function opcoesCookieOauth(seguro: boolean) {
  return {
    httpOnly: true,
    secure: seguro,
    sameSite: "lax" as const,
    maxAge: VALIDADE_COOKIE_S,
    path: "/",
  };
}

export function urlAutorizacao(pedido: PedidoOauth): string {
  const clientId = process.env.ML_CLIENT_ID;
  const redirectUri = process.env.ML_REDIRECT_URI;
  if (!clientId || !redirectUri) throw new ErroMercadoLivre("config");

  const url = new URL(URL_AUTORIZACAO_ML);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", pedido.state);
  url.searchParams.set("code_challenge", desafioPkce(pedido.code_verifier));
  url.searchParams.set("code_challenge_method", "S256");
  return url.toString();
}

function credenciais(): { clientId: string; clientSecret: string; redirectUri: string } {
  const clientId = process.env.ML_CLIENT_ID;
  const clientSecret = process.env.ML_CLIENT_SECRET;
  const redirectUri = process.env.ML_REDIRECT_URI;
  if (!clientId || !clientSecret || !redirectUri) throw new ErroMercadoLivre("config");
  return { clientId, clientSecret, redirectUri };
}

function tokensDe(corpo: unknown): TokensMl {
  if (!corpo || typeof corpo !== "object") throw new ErroMercadoLivre("falha");
  const dados = corpo as Record<string, unknown>;
  if (
    typeof dados.access_token !== "string" ||
    typeof dados.refresh_token !== "string" ||
    typeof dados.expires_in !== "number" ||
    (typeof dados.user_id !== "number" && typeof dados.user_id !== "string")
  ) {
    throw new ErroMercadoLivre("falha");
  }
  return {
    access_token: dados.access_token,
    refresh_token: dados.refresh_token,
    expires_in: dados.expires_in,
    scope: typeof dados.scope === "string" ? dados.scope : undefined,
    user_id: dados.user_id,
  };
}

async function lerJson(resposta: Response): Promise<unknown> {
  try {
    return await resposta.json();
  } catch {
    return null;
  }
}

function codigoErro(corpo: unknown, fallback: string): string {
  if (corpo && typeof corpo === "object") {
    const dados = corpo as Record<string, unknown>;
    if (typeof dados.error === "string" && dados.error) return dados.error;
    if (typeof dados.message === "string" && dados.message.includes("invalid_operator_user_id")) {
      return "invalid_operator_user_id";
    }
  }
  return fallback;
}

async function postToken(campos: Record<string, string>, prazo = Infinity): Promise<TokensMl> {
  const tempo = Math.min(TEMPO_LIMITE_TOKEN_MS, prazo - Date.now());
  if (tempo <= 0) throw new ErroMercadoLivre("prazo");
  const corpo = new URLSearchParams(campos);
  const resposta = await fetch(URL_TOKEN_ML, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/x-www-form-urlencoded",
    },
    body: corpo,
    signal: AbortSignal.timeout(tempo),
  });
  const json = await lerJson(resposta);
  if (!resposta.ok) throw new ErroMercadoLivre(codigoErro(json, "falha"));
  return tokensDe(json);
}

export async function trocarCodigo(code: string, codeVerifier: string): Promise<TokensMl> {
  if (modoSimulado()) {
    if (code !== CODIGO_SIMULADO) throw new ErroMercadoLivre("falha");
    return TOKEN_SIMULADO;
  }
  const { clientId, clientSecret, redirectUri } = credenciais();
  return postToken({
    grant_type: "authorization_code",
    client_id: clientId,
    client_secret: clientSecret,
    code,
    redirect_uri: redirectUri,
    code_verifier: codeVerifier,
  });
}

export async function renovarTokens(refreshToken: string, prazo?: number): Promise<TokensMl> {
  if (modoSimulado()) {
    if (!refreshToken) throw new ErroMercadoLivre("invalid_grant");
    return TOKEN_RENOVADO_SIMULADO;
  }
  const { clientId, clientSecret } = credenciais();
  return postToken({
    grant_type: "refresh_token",
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
  }, prazo);
}

export async function buscarApelido(accessToken: string): Promise<string | null> {
  if (modoSimulado()) return USUARIO_SIMULADO.nickname;

  const resposta = await fetch(URL_USUARIO_ML, {
    headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" },
  });
  const json = await lerJson(resposta);
  if (!resposta.ok || !json || typeof json !== "object") return null;
  const nickname = (json as Record<string, unknown>).nickname;
  return typeof nickname === "string" && nickname ? nickname : null;
}
