import { afterEach, describe, expect, it, vi } from "vitest";
import {
  classificarErroCallback,
  classificarErroEnvio,
  classificarErroCodigo,
  emailDoCookie,
  lerCodigo,
  loginComCodigo,
  mensagemErroLogin,
  mensagemLinkEnviado,
  segundosParaReenvio,
  temVerificadorPkce,
  MENSAGEM_FALHA_ENVIO,
  MENSAGEM_LIMITE_HORA,
  MENSAGEM_LINK_EXPIRADO,
  MENSAGEM_OUTRO_NAVEGADOR,
} from "./login";

describe("login", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("liga o código só quando LOGIN_COM_CODIGO é 1", () => {
    vi.stubEnv("LOGIN_COM_CODIGO", "1");
    expect(loginComCodigo()).toBe(true);

    vi.stubEnv("LOGIN_COM_CODIGO", "true");
    expect(loginComCodigo()).toBe(false);

    vi.stubEnv("LOGIN_COM_CODIGO", "0");
    expect(loginComCodigo()).toBe(false);

    vi.stubEnv("LOGIN_COM_CODIGO", "");
    expect(loginComCodigo()).toBe(false);
  });

  it("monta a mensagem de link enviado com o e-mail", () => {
    expect(mensagemLinkEnviado("vendedor@pilar.test")).toBe(
      "Enviamos um link de acesso para vendedor@pilar.test. Abra o link neste mesmo navegador.",
    );
    expect(mensagemLinkEnviado("vendedor@pilar.test", true)).toBe(
      "Enviamos um link de acesso para vendedor@pilar.test. Abra o link neste mesmo navegador ou digite o código.",
    );
  });

  it("trata a espera de 60 segundos como envio já feito", () => {
    expect(
      classificarErroEnvio({
        code: "over_email_send_rate_limit",
        status: 429,
        message: "For security purposes, you can only request this after 57 seconds",
      }),
    ).toBe("espera");
  });

  it("reconhece o limite de e-mails por hora", () => {
    expect(
      classificarErroEnvio({
        code: "over_email_send_rate_limit",
        status: 429,
        message: "email rate limit exceeded",
      }),
    ).toBe("limite");
  });

  it("pede para esperar quando o limite de pedidos por IP estoura", () => {
    expect(
      classificarErroEnvio({
        code: "over_request_rate_limit",
        status: 429,
        message: "Request rate limit reached",
      }),
    ).toBe("limite");
  });

  it("classifica outra falha de envio sem usar o texto técnico", () => {
    expect(
      classificarErroEnvio({
        code: "unexpected_failure",
        status: 500,
        message: "Error sending magic link email",
      }),
    ).toBe("falha");
  });

  it("reconhece callback sem verificador PKCE como outro navegador", () => {
    expect(
      classificarErroCallback(
        { message: "invalid request: both auth code and code verifier should be non-empty" },
        { temCodigo: true, temVerificador: false },
      ),
    ).toBe("navegador");
    expect(temVerificadorPkce([])).toBe(false);
    expect(
      temVerificadorPkce([{ name: "sb-localhost-auth-token-code-verifier", value: "abc" }]),
    ).toBe(true);
  });

  it("reconhece link expirado ou já usado pelos códigos do Auth", () => {
    expect(classificarErroCallback({ code: "otp_expired", message: "Email link is invalid or has expired" })).toBe(
      "link",
    );
    expect(classificarErroCallback({ code: "flow_state_not_found" })).toBe("link");
    expect(classificarErroCallback({ code: "flow_state_expired" })).toBe("link");
  });

  it("mostra só mensagens em português, sem código técnico", () => {
    expect(mensagemErroLogin("limite")).toBe(MENSAGEM_LIMITE_HORA);
    expect(mensagemErroLogin("navegador")).toBe(
      "Esse link foi aberto em outro navegador ou aparelho e não vale mais. Peça outro abaixo e use o código do novo e-mail, ou abra o link neste mesmo navegador.",
    );
    expect(mensagemErroLogin("navegador")).toBe(MENSAGEM_OUTRO_NAVEGADOR);
    expect(mensagemErroLogin("link")).toBe(MENSAGEM_LINK_EXPIRADO);
    expect(mensagemErroLogin("envio")).toBe(MENSAGEM_FALHA_ENVIO);
    expect(mensagemErroLogin("over_email_send_rate_limit")).toBe(MENSAGEM_FALHA_ENVIO);
    expect(mensagemErroLogin("otp_expired")).toBe(MENSAGEM_FALHA_ENVIO);
  });

  it("conta os segundos que faltam para reenviar", () => {
    const agora = 1_700_000_000_000;
    expect(segundosParaReenvio(agora - 3_000, agora)).toBe(57);
    expect(segundosParaReenvio(agora - 60_000, agora)).toBe(0);
    expect(segundosParaReenvio(0, agora)).toBe(60);
  });

  it("só aceita e-mail plausível vindo do cookie", () => {
    expect(emailDoCookie(" vendedor@pilar.test ")).toBe("vendedor@pilar.test");
    expect(emailDoCookie("sem-arroba")).toBe("");
    expect(emailDoCookie(undefined)).toBe("");
  });

  it("lê o código com espaços e nos tamanhos que o Supabase permite", () => {
    expect(lerCodigo(" 123 456 ")).toBe("123456");
    expect(lerCodigo("123-456")).toBe("123456");
    expect(lerCodigo("12345678")).toBe("12345678");
    expect(lerCodigo("12345")).toBe("");
    expect(lerCodigo("12345678901")).toBe("");
    expect(lerCodigo("abc123456")).toBe("");
  });

  it("separa código errado de vencido pela hora do envio", () => {
    const agora = 1_700_000_000_000;
    const erro = { code: "otp_expired", status: 403 };
    expect(classificarErroCodigo(erro, agora - 3_599_000, agora)).toBe("errado");
    expect(classificarErroCodigo(erro, agora - 3_600_000, agora)).toBe("vencido");
    expect(classificarErroCodigo(erro, 0, agora)).toBe("recusado");
    expect(classificarErroCodigo(erro, Number.NaN, agora)).toBe("recusado");
  });
});
