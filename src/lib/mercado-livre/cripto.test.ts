import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cifrar, decifrar, ErroCripto } from "./cripto";

const TOKEN = "token-acesso-em-texto-puro";

describe("criptografia dos tokens do Mercado Livre", () => {
  beforeEach(() => {
    process.env.ML_TOKEN_KEY = randomBytes(32).toString("base64");
  });

  afterEach(() => {
    delete process.env.ML_TOKEN_KEY;
  });

  it("faz a ida e volta e o texto cifrado é diferente do original", () => {
    const cifrado = cifrar(TOKEN);

    expect(cifrado).not.toBe(TOKEN);
    expect(cifrado).not.toContain(TOKEN);
    expect(decifrar(cifrado)).toBe(TOKEN);
  });

  it("gera textos cifrados diferentes para o mesmo token", () => {
    expect(cifrar(TOKEN)).not.toBe(cifrar(TOKEN));
  });

  it("falha sem devolver o token quando a chave não confere", () => {
    const cifrado = cifrar(TOKEN);
    process.env.ML_TOKEN_KEY = randomBytes(32).toString("base64");

    expect(() => decifrar(cifrado)).toThrow(ErroCripto);
    try {
      decifrar(cifrado);
    } catch (erro) {
      expect(String(erro)).not.toContain(TOKEN);
      expect(String(erro)).not.toContain(cifrado);
    }
  });

  it("recusa chave ausente ou com tamanho errado", () => {
    delete process.env.ML_TOKEN_KEY;
    expect(() => cifrar(TOKEN)).toThrow(ErroCripto);

    process.env.ML_TOKEN_KEY = Buffer.from("curta").toString("base64");
    expect(() => cifrar(TOKEN)).toThrow(ErroCripto);
  });
});
