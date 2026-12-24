import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const MIGRATIONS = resolve(__dirname, "../../supabase/migrations");

/**
 * Postgres de verdade, em memória, com os papéis do Supabase e as migrations do
 * repositório aplicadas em ordem. Serve para testar o que o SQL faz, e não o texto dele.
 */
export async function subirBanco() {
  const db = new PGlite();
  await db.exec(`
    create role anon nologin noinherit;
    create role authenticated nologin noinherit;
    create role service_role nologin noinherit bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
    $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  `);
  for (const arquivo of readdirSync(MIGRATIONS).filter((nome) => nome.endsWith(".sql")).sort()) {
    await db.exec(readFileSync(resolve(MIGRATIONS, arquivo), "utf8"));
  }

  type Linha = Record<string, unknown>;

  /** Consulta como o PostgREST faz: papel e JWT do vendedor, com a RLS valendo. */
  async function como<T = Linha>(usuario: string | null, sql: string, params: unknown[] = []): Promise<T[]> {
    return db.transaction(async (tx) => {
      const papel = usuario ? "authenticated" : "anon";
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: usuario ?? undefined, role: papel })]);
      await tx.exec(`set local role ${papel}`);
      return (await tx.query<T>(sql, params)).rows;
    });
  }

  /** Consulta sem RLS, só para preparar e conferir. */
  async function conferir<T = Linha>(sql: string, params: unknown[] = []): Promise<T[]> {
    return (await db.query<T>(sql, params)).rows;
  }

  return { como, conferir, fechar: () => db.close() };
}
