import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const raiz = resolve(__dirname, "../../..");

describe("migration 0004 do Mercado Livre", () => {
  const sql = readFileSync(resolve(raiz, "supabase/migrations/0004_mercado_livre.sql"), "utf8");
  const init = readFileSync(resolve(raiz, "supabase/migrations/0001_init.sql"), "utf8");

  it("não altera a migration 0001 já mergeada", () => {
    expect(init).toContain("unique (canal, id_externo)");
    expect(init).toContain("on delete cascade");
    expect(init).not.toContain("escopos");
  });

  it("adiciona escopos, atualizada_em e unicidade por vendedor", () => {
    expect(sql).toContain("escopos text");
    expect(sql).toContain("atualizada_em timestamptz");
    expect(sql).toContain("unique (user_id, canal, id_externo)");
    expect(sql).toContain("on delete set null");
    expect(sql).not.toContain("valor_estoque");
  });
});
