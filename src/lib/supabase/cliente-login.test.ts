// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const createServerClient = vi.fn();
const cookieStore = {
  getAll: () => [],
  set: vi.fn(),
};
const cabecalhos = {
  get: vi.fn<(nome: string) => string | null>(),
};

vi.mock("@supabase/ssr", () => ({
  createServerClient: (...args: unknown[]) => createServerClient(...args),
}));
vi.mock("next/headers", () => ({
  cookies: async () => cookieStore,
  headers: async () => cabecalhos,
}));

const CHAVE_PUBLICA = "chave-publica-ficticia";
const CHAVE_SECRETA = "sb_secret_teste_ficticio";
const CHAVE_LEGADA = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.service_role.ficticio";

function clienteFalso() {
  return {
    auth: {
      signInWithOtp: vi.fn(),
      verifyOtp: vi.fn(),
      exchangeCodeForSession: vi.fn(),
    },
    from: vi.fn(),
  };
}

describe("createClienteLogin", () => {
  beforeEach(() => {
    vi.resetModules();
    createServerClient.mockReset();
    createServerClient.mockReturnValue(clienteFalso());
    cabecalhos.get.mockReset();
    cabecalhos.get.mockReturnValue(null);
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://pilar.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", CHAVE_PUBLICA);
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("com chave secreta válida e IP, encaminha o IP do vendedor", async () => {
    vi.stubEnv("SUPABASE_SECRET_KEY", CHAVE_SECRETA);
    cabecalhos.get.mockImplementation((nome) => (nome === "x-real-ip" ? "203.0.113.10" : null));

    const { createClienteLogin } = await import("./server");
    await createClienteLogin();

    expect(createServerClient).toHaveBeenCalledWith(
      "https://pilar.supabase.co",
      CHAVE_SECRETA,
      expect.objectContaining({
        cookieOptions: expect.objectContaining({ httpOnly: true }),
        global: { headers: { "sb-forwarded-for": "203.0.113.10" } },
      }),
    );
  });

  it("sem chave secreta, usa a chave pública e não encaminha IP", async () => {
    cabecalhos.get.mockImplementation((nome) => (nome === "x-real-ip" ? "203.0.113.10" : null));

    const { createClienteLogin } = await import("./server");
    await createClienteLogin();

    expect(createServerClient).toHaveBeenCalledWith(
      "https://pilar.supabase.co",
      CHAVE_PUBLICA,
      expect.not.objectContaining({ global: expect.anything() }),
    );
  });

  it("recusa chave de outro formato, inclusive a service_role legada", async () => {
    vi.stubEnv("SUPABASE_SECRET_KEY", CHAVE_LEGADA);
    cabecalhos.get.mockImplementation((nome) => (nome === "x-real-ip" ? "203.0.113.10" : null));

    const { createClienteLogin } = await import("./server");
    await createClienteLogin();

    expect(createServerClient.mock.calls[0]?.[1]).toBe(CHAVE_PUBLICA);
    expect(createServerClient.mock.calls[0]?.[2]).not.toHaveProperty("global");
  });

  it("sem IP válido, usa a chave pública mesmo com a chave secreta", async () => {
    vi.stubEnv("SUPABASE_SECRET_KEY", CHAVE_SECRETA);

    const { createClienteLogin } = await import("./server");
    await createClienteLogin();

    expect(createServerClient.mock.calls[0]?.[1]).toBe(CHAVE_PUBLICA);
    expect(createServerClient.mock.calls[0]?.[2]).not.toHaveProperty("global");
  });

  it("expõe só as três funções de login", async () => {
    const { createClienteLogin } = await import("./server");
    const cliente = await createClienteLogin();

    expect(Object.keys(cliente).sort()).toEqual([
      "exchangeCodeForSession",
      "signInWithOtp",
      "verifyOtp",
    ]);
    expect(cliente).not.toHaveProperty("from");
    expect(cliente).not.toHaveProperty("auth");
  });
});

function arquivosFonte(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) return arquivosFonte(caminho);
    return /\.(ts|tsx|js|jsx)$/.test(nome) ? [caminho] : [];
  });
}

describe("chave secreta do login", () => {
  const raiz = resolve(__dirname, "../../..");

  it("só o cliente de servidor lê SUPABASE_SECRET_KEY", () => {
    const leitores = arquivosFonte(join(raiz, "src"))
      .filter((arquivo) => /process\.env\.SUPABASE_SECRET_KEY/.test(readFileSync(arquivo, "utf8")))
      .map((arquivo) => relative(raiz, arquivo).replaceAll("\\", "/"));

    expect(leitores).toEqual(["src/lib/supabase/server.ts"]);
  });

  it("nenhum componente de cliente importa o módulo que lê a chave", () => {
    const clientes = arquivosFonte(join(raiz, "src")).filter((arquivo) =>
      /^["']use client["']/.test(readFileSync(arquivo, "utf8").trimStart()),
    );

    for (const arquivo of clientes) {
      const fonte = readFileSync(arquivo, "utf8");
      expect(fonte, relative(raiz, arquivo)).not.toMatch(/@\/lib\/supabase\/server/);
      expect(fonte, relative(raiz, arquivo)).not.toMatch(/SUPABASE_SECRET_KEY/);
    }
  });
});
