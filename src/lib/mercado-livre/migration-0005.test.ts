import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const raiz = resolve(__dirname, "../../..");

describe("migration 0005 do valor de estoque", () => {
  const sql = readFileSync(resolve(raiz, "supabase/migrations/0005_valor_estoque_preco_venda.sql"), "utf8");
  const init = readFileSync(resolve(raiz, "supabase/migrations/0001_init.sql"), "utf8");
  const conexao = readFileSync(resolve(raiz, "supabase/migrations/0004_mercado_livre.sql"), "utf8");

  it("não altera as migrations já mergeadas", () => {
    expect(init).toContain("sum(quantidade * custo_centavos)");
    expect(init).toContain("create view valor_estoque");
    expect(conexao).not.toContain("valor_estoque");
    expect(conexao).not.toContain("importar_anuncio_mercado_livre");
  });

  it("grava peça e anúncio juntos, sem mudar quantidade nem custo na reimportação", () => {
    expect(sql).toContain("security invoker");
    expect(sql).toContain("set search_path = public");
    expect(sql).toContain("insert into produtos");
    expect(sql).toContain("insert into anuncios");
    expect(sql).toContain("custo_centavos");
    expect(sql).toContain("return 'atualizado'");
    expect(sql).toContain("return 'ignorado'");
    expect(sql).toMatch(/update anuncios[\s\S]*return 'atualizado'/);
    expect(sql).not.toMatch(/update produtos/);
  });

  it("recria valor_estoque com preço de venda, pecas_sem_preco e security_invoker", () => {
    expect(sql).toContain("security_invoker = true");
    expect(sql).toContain("pecas_sem_preco");
    expect(sql).toContain("p.quantidade * preco.preco_centavos");
    expect(sql).toContain("canal = 'mercado_livre'");
    expect(sql).toContain("status = 'ativo'");
    expect(sql).toContain("atualizado_em desc");
    expect(sql).not.toContain("custo_centavos *");
    expect(sql).not.toContain("quantidade * custo_centavos");
  });

  it("escolhe o preço do Mercado Livre antes de outro canal e ignora peça sem preço", () => {
    const ordemMl = sql.indexOf("case when a.canal = 'mercado_livre' then 0 else 1 end");
    const ordemAtivo = sql.indexOf("case when a.status = 'ativo' then 0 else 1 end");
    const ordemRecente = sql.indexOf("a.atualizado_em desc");
    expect(ordemMl).toBeGreaterThan(-1);
    expect(ordemAtivo).toBeGreaterThan(ordemMl);
    expect(ordemRecente).toBeGreaterThan(ordemAtivo);
    expect(sql).toContain("a.preco_centavos is not null");
    expect(sql).toContain("count(*) filter (where preco.preco_centavos is null)");
  });
});
