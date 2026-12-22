// Só importe este arquivo em código de servidor. Tokens nunca vão ao navegador.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const TAMANHO_IV = 12;
const TAMANHO_TAG = 16;
const TAMANHO_CHAVE = 32;

export class ErroCripto extends Error {
  constructor() {
    super("falha_cripto");
    this.name = "ErroCripto";
  }
}

function chave(): Buffer {
  const bruta = process.env.ML_TOKEN_KEY;
  if (!bruta) throw new ErroCripto();
  const bytes = Buffer.from(bruta, "base64");
  if (bytes.length !== TAMANHO_CHAVE) throw new ErroCripto();
  return bytes;
}

/** AES-256-GCM com IV aleatório. Guarda base64(iv || tag || ciphertext). */
export function cifrar(texto: string): string {
  const iv = randomBytes(TAMANHO_IV);
  const cipher = createCipheriv("aes-256-gcm", chave(), iv);
  const ciphertext = Buffer.concat([cipher.update(texto, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ciphertext]).toString("base64");
}

export function decifrar(payload: string): string {
  try {
    const buf = Buffer.from(payload, "base64");
    if (buf.length < TAMANHO_IV + TAMANHO_TAG + 1) throw new ErroCripto();
    const iv = buf.subarray(0, TAMANHO_IV);
    const tag = buf.subarray(TAMANHO_IV, TAMANHO_IV + TAMANHO_TAG);
    const ciphertext = buf.subarray(TAMANHO_IV + TAMANHO_TAG);
    const decipher = createDecipheriv("aes-256-gcm", chave(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  } catch {
    // Não registra o payload: pode ser o token cifrado ou lixo de uma chave errada.
    throw new ErroCripto();
  }
}
