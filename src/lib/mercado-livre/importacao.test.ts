import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cifrar } from "./cripto";
import { importarAnunciosMercadoLivre } from "./importacao";

type RpcCall = Record<string, unknown>;

function clienteImportacao(opcoes?: {
  rpcs?: Array<"criado" | "atualizado" | "ignorado" | "erro">;
}) {
  const rpcs: RpcCall[] = [];
  let indice = 0;
  const fila = opcoes?.rpcs ?? [];

  return {
    rpcs,
    client: {
      from: vi.fn(() => ({
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            eq: vi.fn(() => ({
              maybeSingle: vi.fn(async () => ({
                data: {
                  id: "conta-1",
                  user_id: "user-1",
                  apelido: "LOJA",
                  id_externo: "1001",
                  access_token_cifrado: cifrar("token-acesso-secreto"),
                  refresh_token_cifrado: cifrar("token-refresh-secreto"),
                  token_expira_em: new Date(Date.now() + 30 * 60_000).toISOString(),
                },
              })),
            })),
          })),
        })),
      })),
      rpc: vi.fn(async (_nome: string, args: RpcCall) => {
        rpcs.push(args);
        const proximo = fila[indice] ?? "criado";
        indice += 1;
        if (proximo === "erro") return { data: null, error: { message: "falhou" } };
        return { data: proximo, error: null };
      }),
    },
  };
}

describe("importação do Mercado Livre", () => {
  beforeEach(() => {
    process.env.ML_TOKEN_KEY = randomBytes(32).toString("base64");
    vi.stubEnv("ML_MOCK", "1");
    vi.stubEnv("VERCEL_ENV", "preview");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    delete process.env.ML_TOKEN_KEY;
  });

  it("grava cada anúncio pela função SQL e não devolve token", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const memoria = clienteImportacao({ rpcs: ["criado", "criado", "ignorado"] });

    const resultado = await importarAnunciosMercadoLivre(memoria.client as never, "user-1");

    expect(fetchMock).not.toHaveBeenCalled();
    expect(resultado).toEqual({
      ok: true,
      mensagem: "2 anúncios entraram e 0 foram atualizados.",
      entraram: 2,
      atualizados: 0,
    });
    expect(JSON.stringify(resultado)).not.toMatch(/token/i);
    expect(memoria.client.rpc).toHaveBeenCalledWith(
      "importar_anuncio_mercado_livre",
      expect.objectContaining({
        p_id_externo: "MLB1001",
        p_quantidade: 10,
        p_preco_centavos: 10000,
        p_status: "ativo",
      }),
    );
    expect(memoria.rpcs.map((r) => r.p_status)).toEqual(["ativo", "pausado", "encerrado"]);
  });

  it("na reimportação conta os anúncios atualizados", async () => {
    const memoria = clienteImportacao({ rpcs: ["atualizado", "atualizado", "ignorado"] });

    await expect(importarAnunciosMercadoLivre(memoria.client as never, "user-1")).resolves.toEqual({
      ok: true,
      mensagem: "0 anúncios entraram e 2 foram atualizados.",
      entraram: 0,
      atualizados: 2,
    });
  });

  it("se a busca falhar, devolve erro curto e não grava nada", async () => {
    vi.stubEnv("ML_MOCK", "");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ error: "unavailable" }, { status: 500 })),
    );
    const memoria = clienteImportacao();

    const resultado = await importarAnunciosMercadoLivre(memoria.client as never, "user-1");

    expect(resultado).toEqual({
      ok: false,
      erro: "Não foi possível importar os anúncios. Tente de novo.",
    });
    expect(memoria.client.rpc).not.toHaveBeenCalled();
    expect(JSON.stringify(resultado)).not.toContain("token-acesso-secreto");
  });

  it("falha ao gravar um anúncio não devolve token", async () => {
    const memoria = clienteImportacao({ rpcs: ["criado", "erro"] });

    const resultado = await importarAnunciosMercadoLivre(memoria.client as never, "user-1");

    expect(resultado.ok).toBe(false);
    expect(JSON.stringify(resultado)).not.toMatch(/token/i);
  });

  it.each([
    "a leitura da conta",
    "a gravação do token renovado",
  ])("se %s falhar, pede para tentar de novo, não para conectar", async (falha) => {
    const error = { code: "57014", message: "canceling statement due to statement timeout" };
    const conta = {
      id: "conta-1",
      user_id: "user-1",
      id_externo: "1001",
      refresh_token_cifrado: cifrar("token-refresh-secreto"),
      token_expira_em: null,
    };
    const consulta = {
      select: vi.fn(() => consulta),
      update: vi.fn(() => consulta),
      eq: vi.fn(() => consulta),
      maybeSingle: vi.fn(async () => (falha === "a leitura da conta" ? { data: null, error } : { data: conta, error: null })),
      then: (resolve: (valor: object) => unknown) => Promise.resolve({ data: null, error }).then(resolve),
    };
    const client = { from: vi.fn(() => consulta), rpc: vi.fn() };

    await expect(importarAnunciosMercadoLivre(client as never, "user-1")).resolves.toEqual({
      ok: false,
      erro: "Não foi possível importar os anúncios. Tente de novo.",
    });
    expect(client.rpc).not.toHaveBeenCalled();
  });
});
