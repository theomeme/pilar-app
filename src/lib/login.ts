/** Mensagens e classificação dos erros de login por link no e-mail. */

export const ESPERA_REENVIO_SEGUNDOS = 60;

export const COOKIE_EMAIL_LOGIN = "pilar_email_login";
export const COOKIE_REENVIO_LOGIN = "pilar_login_reenvio_em";

export const MENSAGEM_EMAIL_VAZIO = "Informe um e-mail.";
export const MENSAGEM_FALHA_ENVIO = "Não foi possível enviar o link. Tente de novo.";
export const MENSAGEM_LIMITE_HORA =
  "Muitos pedidos de link em pouco tempo. Espere um pouco e tente de novo. Se um link já chegou, use o mais recente.";
export const MENSAGEM_OUTRO_NAVEGADOR =
  "Esse link foi aberto em outro navegador ou aparelho e não vale mais. Peça um novo link abaixo e abra no mesmo navegador em que você pediu.";
export const MENSAGEM_LINK_EXPIRADO = "Esse link expirou ou já foi usado. Peça um novo abaixo.";

export type ErroAuth = {
  message?: string;
  code?: string;
  status?: number;
  name?: string;
};

export type FalhaEnvio = "espera" | "limite" | "falha";
export type FalhaCallback = "navegador" | "link";

export function mensagemLinkEnviado(email: string): string {
  return `Enviamos um link de acesso para ${email}. Abra o e-mail neste mesmo navegador.`;
}

export function mensagemErroLogin(erro: string | undefined): string | null {
  if (!erro) return null;
  if (erro === "email") return MENSAGEM_EMAIL_VAZIO;
  if (erro === "limite") return MENSAGEM_LIMITE_HORA;
  if (erro === "navegador") return MENSAGEM_OUTRO_NAVEGADOR;
  if (erro === "link") return MENSAGEM_LINK_EXPIRADO;
  return MENSAGEM_FALHA_ENVIO;
}

export function segundosParaReenvio(enviadoEmMs: number, agora = Date.now()): number {
  if (!Number.isFinite(enviadoEmMs) || enviadoEmMs <= 0) return ESPERA_REENVIO_SEGUNDOS;
  const restante = ESPERA_REENVIO_SEGUNDOS - Math.floor((agora - enviadoEmMs) / 1000);
  return Math.max(0, restante);
}

export function emailDoCookie(valor: string | undefined): string {
  const email = (valor ?? "").trim();
  if (!email || !email.includes("@") || email.length > 320) return "";
  return email;
}

/**
 * Os dois limites de e-mail do Auth compartilham o código
 * `over_email_send_rate_limit`. A espera de ~60 s por endereço volta como
 * "For security purposes, you can only request this after N seconds"; o teto
 * por hora volta como "email rate limit exceeded". Sem a mensagem, o código
 * sozinho cai no limite por hora.
 */
export function classificarErroEnvio(erro: ErroAuth): FalhaEnvio {
  const mensagem = erro.message ?? "";

  if (/only request this after \d+ seconds/i.test(mensagem)) return "espera";

  if (
    erro.code === "over_email_send_rate_limit" ||
    /email rate limit exceeded/i.test(mensagem)
  ) {
    return "limite";
  }

  return "falha";
}

export function temVerificadorPkce(
  cookies: { name: string; value: string }[],
): boolean {
  return cookies.some((cookie) => {
    const nome = cookie.name;
    const ehVerificador =
      nome.endsWith("-code-verifier") || nome.includes("-code-verifier.");
    return ehVerificador && cookie.value.trim() !== "";
  });
}

export function classificarErroCallback(
  erro: ErroAuth | null,
  opcoes?: { temCodigo?: boolean; temVerificador?: boolean },
): FalhaCallback {
  if (opcoes?.temCodigo && opcoes.temVerificador === false) return "navegador";

  const mensagem = erro?.message ?? "";
  const codigo = erro?.code ?? "";
  const nome = erro?.name ?? "";

  if (
    nome === "AuthPKCECodeVerifierMissingError" ||
    /code verifier/i.test(mensagem) ||
    /both auth code and code verifier/i.test(mensagem)
  ) {
    return "navegador";
  }

  if (
    codigo === "otp_expired" ||
    codigo === "flow_state_expired" ||
    codigo === "flow_state_not_found" ||
    codigo === "bad_code_verifier"
  ) {
    return "link";
  }

  return "link";
}

export function opcoesCookieLogin(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}
