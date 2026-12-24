import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const pasta = resolve(__dirname, "../../supabase/migrations");
const ler = (arquivo: string) => readFileSync(resolve(pasta, arquivo), "utf8");

describe("migration 0009 do valor de estoque", () => {
  const original = ler("0005_valor_estoque_preco_venda.sql");
  // Vale no banco a última migration que define a view.
  const vigente = readdirSync(pasta)
    .sort()
    .map(ler)
    .filter((sql) => /create (or replace )?view valor_estoque/.test(sql))
    .at(-1)!;

  it("multiplica em bigint: R$ 3.000 × 9.999 unidades não cabe em integer", () => {
    expect(vigente).toContain("sum(p.quantidade::bigint * preco.preco_centavos)");
  });

  it("mantém a RLS do vendedor, as permissões da view e o tipo da coluna", () => {
    expect(vigente).toContain("create or replace view valor_estoque\nwith (security_invoker = true) as");
    expect(vigente).not.toContain("drop view");
    expect(vigente).toContain("::bigint as valor_centavos");
  });

  it("escolhe o preço de cada peça na mesma ordem da 0005", () => {
    const escolha = (sql: string) => sql.match(/left join lateral[\s\S]+?on true/)?.[0];
    expect(escolha(original)).toContain("order by");
    expect(escolha(vigente)).toBe(escolha(original));
  });
});
