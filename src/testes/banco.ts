import { PGlite } from "@electric-sql/pglite";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const pasta = resolve(__dirname, "../../supabase/migrations");
export const MIGRATIONS = readdirSync(pasta).filter((nome) => nome.endsWith(".sql")).sort();

/**
 * Postgres em memória com as migrations do projeto, para testar o que o SQL faz
 * e não só o que ele diz. Use com `// @vitest-environment node` no topo do teste.
 *
 * `permissaoAutomatica: false` imita os projetos do Supabase desde 30/10/2026: tabela e
 * view só abrem para o app com o `grant` da migration. O padrão imita os bancos anteriores.
 */
export async function subirBanco({ permissaoAutomatica = true, migrations = MIGRATIONS } = {}) {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth, public to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on functions to anon, authenticated;
  `);
  if (!permissaoAutomatica) {
    await db.exec(`alter default privileges in schema public
      revoke select, insert, update, delete on tables from anon, authenticated`);
  }
  const aplicar = async (migration: string) => {
    await db.exec(readFileSync(resolve(pasta, migration), "utf8"));
  };
  for (const migration of migrations) await aplicar(migration);

  return {
    aplicar,
    /** Consulta sem RLS, para conferir o resultado por fora. */
    async conferir<Linha>(sql: string, params: unknown[] = []) {
      return (await db.query<Linha>(sql, params)).rows;
    },
    async criarVendedor() {
      const id = crypto.randomUUID();
      await db.query("insert into auth.users values ($1)", [id]);
      return id;
    },
    /** Consulta com o papel e a RLS do vendedor, ou de visitante quando ele é null. */
    async como<Linha>(vendedor: string | null, sql: string, params: unknown[] = []) {
      return db.transaction(async (tx) => {
        await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [vendedor ?? ""]);
        await tx.exec(`set local role ${vendedor ? "authenticated" : "anon"}`);
        return (await tx.query<Linha>(sql, params)).rows;
      });
    },
    fechar: () => db.close(),
  };
}
