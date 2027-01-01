import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import nextConfig from "../../next.config";

const raiz = resolve(__dirname, "../..");

describe("migration 0003 de venda manual", () => {
  const sql = readFileSync(resolve(raiz, "supabase/migrations/0003_hardening_venda_manual.sql"), "utf8");
  const original = readFileSync(resolve(raiz, "supabase/migrations/0002_venda_manual.sql"), "utf8");

  it("não altera a migration 0002 já mergeada", () => {
    expect(original).toContain("create or replace function registrar_venda_manual");
    expect(original).not.toContain("search_path");
  });

  it("recria a função com search_path, sessão, valores e filtro de dono", () => {
    expect(sql).toContain("set search_path = public");
    expect(sql).toContain("if v_user is null");
    expect(sql).toContain("p_bruto_centavos < 0");
    expect(sql).toContain("p_taxas_centavos < 0");
    expect(sql.match(/user_id = v_user/g)?.length).toBeGreaterThanOrEqual(3);
  });
});

async function cspAtual() {
  expect(nextConfig.headers).toBeTypeOf("function");
  const grupos = await nextConfig.headers!();
  const headers = Object.fromEntries(grupos[0].headers.map((h) => [h.key, h.value]));
  return headers;
}

describe("headers de segurança", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("envia CSP, anti-clickjacking, nosniff, referrer e HSTS", async () => {
    const headers = await cspAtual();

    expect(headers["X-Frame-Options"]).toBe("DENY");
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(headers["Strict-Transport-Security"]).toMatch(/max-age=\d+/);
    expect(headers["Content-Security-Policy"]).toContain("default-src 'self'");
    expect(headers["Content-Security-Policy"]).toContain("https://*.supabase.co");
    expect(headers["Content-Security-Policy"]).toContain("img-src 'self' data: blob: https://*.mlstatic.com;");
    expect(headers["Content-Security-Policy"]).toContain("frame-ancestors 'none'");
  });

  it("em produção não libera localhost nem unsafe-eval na CSP", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const csp = (await cspAtual())["Content-Security-Policy"];

    expect(csp).toContain("connect-src 'self' https://*.supabase.co wss://*.supabase.co");
    expect(csp).not.toContain("localhost");
    expect(csp).not.toContain("127.0.0.1");
    expect(csp).not.toContain("unsafe-eval");
  });

  it("fora de produção libera localhost e unsafe-eval para o Supabase e o Next locais", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const csp = (await cspAtual())["Content-Security-Policy"];

    expect(csp).toContain("http://127.0.0.1:*");
    expect(csp).toContain("http://localhost:*");
    expect(csp).toContain("ws://127.0.0.1:*");
    expect(csp).toContain("ws://localhost:*");
    expect(csp).toContain("'unsafe-eval'");
  });
});
