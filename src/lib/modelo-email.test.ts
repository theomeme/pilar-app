// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { VALIDADE_CODIGO_SEGUNDOS } from "./login";

const raiz = resolve(__dirname, "../..");

describe("modelo de e-mail de acesso", () => {
  const modelo = readFileSync(resolve(raiz, "supabase/templates/acesso.html"), "utf8");
  const config = readFileSync(resolve(raiz, "supabase/config.jsonc"), "utf8");

  it("traz o código e o link no mesmo arquivo", () => {
    expect(modelo).toContain("{{ .Token }}");
    expect(modelo).toContain("{{ .ConfirmationURL }}");
  });

  it("é o modelo de confirmation e de magic_link no Supabase local", () => {
    expect(config).toMatch(
      /"confirmation":\s*\{[^}]*"content_path":\s*"\.\/supabase\/templates\/acesso\.html"/,
    );
    expect(config).toMatch(
      /"magic_link":\s*\{[^}]*"content_path":\s*"\.\/supabase\/templates\/acesso\.html"/,
    );
  });

  it("mantém a validade do código igual à do app", () => {
    const validade = config.match(/"otp_expiry":\s*(\d+)/);
    expect(validade?.[1]).toBe(String(VALIDADE_CODIGO_SEGUNDOS));
  });
});
