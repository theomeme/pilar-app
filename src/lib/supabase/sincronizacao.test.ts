// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createClienteSincronizacao } from "./sincronizacao";

describe("createClienteSincronizacao", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("usa a chave da rotina, sem sessão de vendedor", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://pilar.supabase.co");
    vi.stubEnv("SUPABASE_SYNC_KEY", " sb_secret_teste_ficticio\n");
    const pedido = vi.fn<(url: string, opcoes: RequestInit) => Promise<Response>>(async () => Response.json([]));
    vi.stubGlobal("fetch", pedido);

    await createClienteSincronizacao().from("sincronizacao_conta").select();

    expect(new Headers(pedido.mock.calls[0][1].headers).get("apikey")).toBe("sb_secret_teste_ficticio");
  });

  it.each([
    ["vazia", ""],
    ["service_role legada", "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.service_role.ficticio"],
    ["a chave pública", "sb_publishable_ficticia"],
  ])("recusa a chave %s, sem mostrar o valor no erro", (_, chave) => {
    vi.stubEnv("SUPABASE_SYNC_KEY", chave);

    expect(() => createClienteSincronizacao()).toThrow(/^SUPABASE_SYNC_KEY não é uma chave secreta$/);
  });
});

describe("quem alcança a chave que ignora a RLS", () => {
  const src = resolve(__dirname, "../..");
  const arquivos = readdirSync(src, { recursive: true, encoding: "utf8" })
    .map((arquivo) => arquivo.replaceAll("\\", "/"))
    .filter((arquivo) => /\.tsx?$/.test(arquivo) && !/\.test\.tsx?$/.test(arquivo));
  const comTexto = (texto: RegExp) =>
    arquivos.filter((arquivo) => texto.test(readFileSync(join(src, arquivo), "utf8"))).sort();

  it("só um arquivo lê a chave e cria cliente sem sessão", () => {
    expect(comTexto(/SUPABASE_SYNC_KEY/)).toEqual(["lib/supabase/sincronizacao.ts"]);
    expect(comTexto(/["']@supabase\/supabase-js["']/)).toEqual(["lib/supabase/sincronizacao.ts"]);
  });

  it("só a rotina e as rotas chamadas por outro servidor importam esse cliente", () => {
    const permitidos = /^(lib\/sincronizacao\/|app\/api\/(sincronizacao\/processar|integracoes\/mercadolivre\/notificacoes)\/)/;

    const importam = comTexto(/["'](@\/lib\/supabase|\.|\.\.\/supabase)\/sincronizacao["']/);
    expect(importam).toContain("lib/sincronizacao/processar.ts");
    expect(importam.filter((arquivo) => !permitidos.test(arquivo))).toEqual([]);
  });

  it("nenhum componente de tela importa a rotina", () => {
    const deTela = comTexto(/^\s*["']use client["']/);

    expect(deTela.length).toBeGreaterThan(0);
    expect(deTela.filter((arquivo) => comTexto(/sincronizacao\/(processar|vendas|pausas)["']/).includes(arquivo))).toEqual([]);
  });
});
