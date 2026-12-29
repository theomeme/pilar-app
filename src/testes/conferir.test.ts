// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { MIGRATIONS, subirBanco } from "./banco";

const conferencia = readFileSync(resolve(__dirname, "../../supabase/conferir.sql"), "utf8");

let banco: Awaited<ReturnType<typeof subirBanco>>;

beforeAll(async () => {
  banco = await subirBanco({ permissaoAutomatica: false, migrations: [] });
}, 30_000);
afterAll(() => banco.fechar());

const faltando = async () =>
  (await banco.conferir<{ migration: string; aplicada: string }>(conferencia))
    .filter(({ aplicada }) => aplicada !== "sim")
    .map(({ migration }) => migration);

it("diz o que falta no banco em cada etapa, com uma linha para cada migration", async () => {
  expect(await faltando()).toEqual(MIGRATIONS);

  for (const [i, migration] of MIGRATIONS.entries()) {
    await banco.aplicar(migration);
    expect(await faltando(), `depois da ${migration}`).toEqual(MIGRATIONS.slice(i + 1));
  }
});

it("acusa o que a 0005 desfaz quando alguém a roda de novo", async () => {
  await banco.aplicar("0005_valor_estoque_preco_venda.sql");

  expect((await faltando()).map((migration) => migration.slice(0, 4))).toEqual(["0009", "0010", "0011", "0014"]);
});

it("acusa a função antiga que volta quando alguém roda a 0013 de novo", async () => {
  await banco.aplicar("0013_salvar_peca.sql");

  expect(await faltando()).toContain("0016_base_sincronizacao.sql");
});
