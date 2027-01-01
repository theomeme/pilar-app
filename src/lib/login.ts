/** Mensagens e classificação dos erros de login por link ou código no e-mail. */

export const ESPERA_REENVIO_SEGUNDOS = 60;

/** Igual ao `otp_expiry` de `supabase/config.jsonc` e ao padrão do Supabase em produção. */
export const VALIDADE_CODIGO_SEGUNDOS = 60 * 60;

export const COOKIE_EMAIL_LOGIN = "pilar_email_login";
export const COOKIE_REENVIO_LOGIN = "pilar_login_reenvio_em";

export const MENSAGEM_EMAIL_VAZIO = "Informe um e-mail.";
export const MENSAGEM_FALHA_ENVIO = "Não foi possível enviar o link. Tente de novo.";
export const MENSAGEM_LIMITE_HORA =
  "Muitos pedidos de link em pouco tempo. Espere um pouco e tente de novo. Se um link já chegou, use o mais recente.";
export const MENSAGEM_OUTRO_NAVEGADOR =
  "Esse link foi aberto em outro navegador ou aparelho e não vale mais. Peça outro abaixo e use o código do novo e-mail, ou abra o link neste mesmo navegador.";
export const MENSAGEM_LINK_EXPIRADO = "Esse link expirou ou já foi usado. Peça um novo abaixo.";

export const MENSAGEM_CODIGO_FORMATO = "Digite o código numérico que chegou no e-mail.";
export const MENSAGEM_CODIGO_ERRADO = "Código errado. Confira o código do e-mail mais recente.";
export const MENSAGEM_CODIGO_VENCIDO = "Esse código venceu. Reenvie o link para receber outro.";
export const MENSAGEM_CODIGO_RECUSADO =
  "Código errado ou vencido. Confira o e-mail mais recente ou peça outro.";
export const MENSAGEM_CODIGO_TENTATIVAS =
  "Muitas tentativas em pouco tempo. Espere alguns minutos e tente de novo, ou use o link do e-mail.";
export const MENSAGEM_CODIGO_FALHA = "Não foi possível conferir o código. Tente de novo.";
export const MENSAGEM_CODIGO_INDISPONIVEL =
  "O acesso por código não está disponível. Use o link do e-mail.";

/** Só o valor `1` liga o código. Qualquer outro valor, ou a ausência, deixa o login só com o link. */
export function loginComCodigo(): boolean {
  return process.env.LOGIN_COM_CODIGO === "1";
}

export type ErroAuth = {
  message?: string;
  code?: string;
  status?: number;
  name?: string;
};

export type FalhaEnvio = "espera" | "limite" | "falha";
export type FalhaCallback = "navegador" | "link";
export type FalhaCodigo = "errado" | "vencido" | "recusado" | "tentativas" | "falha";

export function mensagemLinkEnviado(email: string, comCodigo = false): string {
  if (comCodigo) {
    return `Enviamos um link de acesso para ${email}. Abra o link neste mesmo navegador ou digite o código.`;
  }
  return `Enviamos um link de acesso para ${email}. Abra o link neste mesmo navegador.`;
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
 * sozinho cai no limite por hora. O `over_request_rate_limit` conta os pedidos por
 * IP, e a chamada sai do servidor: vários vendedores podem chegar nele juntos.
 */
export function classificarErroEnvio(erro: ErroAuth): FalhaEnvio {
  const mensagem = erro.message ?? "";

  if (/only request this after \d+ seconds/i.test(mensagem)) return "espera";

  if (
    erro.code === "over_email_send_rate_limit" ||
    erro.code === "over_request_rate_limit" ||
    /email rate limit exceeded/i.test(mensagem)
  ) {
    return "limite";
  }

  return "falha";
}

/** Só os dígitos do código, ou vazio se não parecer um. O Supabase permite de 6 a 10 dígitos. */
export function lerCodigo(valor: string): string {
  const codigo = valor.replace(/[\s-]/g, "");
  return /^\d{6,10}$/.test(codigo) ? codigo : "";
}

/**
 * O Auth responde `otp_expired` tanto para código errado quanto para vencido. A hora
 * do envio separa os dois casos; sem ela (código digitado em outro navegador), a
 * mensagem cobre ambos.
 */
export function classificarErroCodigo(
  erro: ErroAuth,
  enviadoEmMs: number,
  agora = Date.now(),
): FalhaCodigo {
  if (erro.status === 429 || erro.code === "over_request_rate_limit") return "tentativas";
  if (erro.code !== "otp_expired") return "falha";
  if (!Number.isFinite(enviadoEmMs) || enviadoEmMs <= 0) return "recusado";
  return agora - enviadoEmMs >= VALIDADE_CODIGO_SEGUNDOS * 1000 ? "vencido" : "errado";
}

export function mensagemErroCodigo(falha: FalhaCodigo): string {
  if (falha === "errado") return MENSAGEM_CODIGO_ERRADO;
  if (falha === "vencido") return MENSAGEM_CODIGO_VENCIDO;
  if (falha === "recusado") return MENSAGEM_CODIGO_RECUSADO;
  if (falha === "tentativas") return MENSAGEM_CODIGO_TENTATIVAS;
  return MENSAGEM_CODIGO_FALHA;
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
