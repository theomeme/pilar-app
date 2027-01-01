import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { apiFalsa, itemFalso, itensFalsos } from "@/testes/mercado-livre-falso";
import { cifrar } from "./cripto";
import { importarAnunciosMercadoLivre } from "./importacao";

type RpcCall = Record<string, unknown>;

function clienteImportacao(falhas: (id: string) => boolean = () => false) {
  const rpcs: RpcCall[] = [];
  const gravados = new Set<string>();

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
        const id = String(args.p_id_externo);
        if (falhas(id)) {
          const error = { code: "PGRST202", message: `sem função para ${args.p_titulo}` };
          return { data: null, error };
        }
        if (gravados.has(id)) return { data: "atualizado", error: null };
        if (args.p_status === "encerrado") return { data: "ignorado", error: null };
        gravados.add(id);
        return { data: "criado", error: null };
      }),
    },
  };
}

function lojaCom(...api: Parameters<typeof apiFalsa>) {
  vi.stubEnv("ML_MOCK", "");
  vi.stubGlobal("fetch", vi.fn(apiFalsa(...api)));
}

describe("importação do Mercado Livre", () => {
  let log: MockInstance<typeof console.error>;
  let resumo: MockInstance<typeof console.info>;

  beforeEach(() => {
    process.env.ML_TOKEN_KEY = randomBytes(32).toString("base64");
    vi.stubEnv("ML_MOCK", "1");
    vi.stubEnv("VERCEL_ENV", "preview");
    log = vi.spyOn(console, "error").mockImplementation(() => {});
    resumo = vi.spyOn(console, "info").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    delete process.env.ML_TOKEN_KEY;
  });

  it("grava cada anúncio pela função SQL e não devolve token", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const memoria = clienteImportacao();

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

  it("numa conta com 417 anúncios, todos entram no catálogo", async () => {
    lojaCom(itensFalsos(417));
    const memoria = clienteImportacao();

    const resultado = await importarAnunciosMercadoLivre(memoria.client as never, "user-1");

    expect(resultado).toEqual({
      ok: true,
      mensagem: "417 anúncios entraram e 0 foram atualizados.",
      entraram: 417,
      atualizados: 0,
    });
    expect(new Set(memoria.rpcs.map((r) => r.p_id_externo)).size).toBe(417);
    expect(memoria.rpcs.find((r) => r.p_id_externo === "MLB417")).toMatchObject({
      p_foto_url: "https://http2.mlstatic.com/D_MLB417-I.jpg",
    });
    expect(log).not.toHaveBeenCalled();
  });

  it("registra no log quantos anúncios a conta tem, quantos vieram e o tempo, sem título nem token", async () => {
    // O Mercado Livre diz que são 3, mas a busca só traz 2 diferentes.
    lojaCom([itemFalso(1), itemFalso(2, { status: "closed" })], ["MLB1", "MLB2", "MLB2"]);

    await importarAnunciosMercadoLivre(clienteImportacao().client as never, "user-1");

    expect(resumo).toHaveBeenCalledTimes(1);
    const linha = resumo.mock.calls[0].join(" ");
    expect(linha).toMatch(
      /3 anúncios na conta, 2 encontrados, 1 novos, 0 atualizados, 1 encerrados\. Busca em \d+\.\d s, gravação em \d+\.\d s\./,
    );
    expect(linha).not.toMatch(/token|Peça/i);
  });

  it("na reimportação conta os anúncios atualizados", async () => {
    const memoria = clienteImportacao();
    await importarAnunciosMercadoLivre(memoria.client as never, "user-1");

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

  it("falha ao gravar um anúncio não impede os outros nem expõe token ou título", async () => {
    lojaCom(itensFalsos(25));
    const memoria = clienteImportacao((id) => id === "MLB3");

    const resultado = await importarAnunciosMercadoLivre(memoria.client as never, "user-1");

    expect(resultado).toEqual({
      ok: true,
      mensagem:
        "24 anúncios entraram e 0 foram atualizados. 1 ficou de fora. Tente importar de novo.",
      entraram: 24,
      atualizados: 0,
    });
    expect(JSON.stringify(resultado)).not.toMatch(/token/i);
    expect(log).toHaveBeenCalledTimes(1);
    const linha = log.mock.calls[0].join(" ");
    expect(linha).toContain("PGRST202");
    expect(linha).not.toMatch(/token|Peça|sem função/i);
  });

  it("avisa quando os dados de um anúncio não voltam do Mercado Livre", async () => {
    lojaCom(itensFalsos(2), ["MLB1", "MLB404", "MLB2"]);
    const memoria = clienteImportacao();

    const resultado = await importarAnunciosMercadoLivre(memoria.client as never, "user-1");

    expect(resultado).toMatchObject({
      ok: true,
      mensagem:
        "2 anúncios entraram e 0 foram atualizados. 1 ficou de fora. Tente importar de novo.",
    });
    expect(log).toHaveBeenCalledTimes(1);
  });

  it("se nenhum anúncio puder ser gravado, devolve erro e um único registro no log", async () => {
    lojaCom(itensFalsos(25));
    const memoria = clienteImportacao(() => true);

    const resultado = await importarAnunciosMercadoLivre(memoria.client as never, "user-1");

    expect(resultado).toEqual({
      ok: false,
      erro: "Não foi possível importar os anúncios. Tente de novo.",
    });
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0].join(" ").match(/PGRST202/g)).toHaveLength(1);
  });

  it.each([
    ["sem anúncios", []],
    ["só com anúncios encerrados", [1, 2].map((n) => itemFalso(n, { status: "closed" }))],
  ])("numa conta %s, pede para conferir a conta", async (_caso, itens) => {
    lojaCom(itens);
    const memoria = clienteImportacao();

    const resultado = await importarAnunciosMercadoLivre(memoria.client as never, "user-1");

    expect(resultado).toEqual({
      ok: false,
      erro: "Esta conta não tem anúncio ativo ou pausado no Mercado Livre. Confira se é a conta certa.",
    });
    expect(log).not.toHaveBeenCalled();
  });

  it("um id repetido em duas páginas da busca entra uma vez só", async () => {
    const itens = itensFalsos(101);
    const ids = itens.map((item) => item.id);
    lojaCom(itens, [...ids.slice(0, 100), "MLB100", "MLB101"]);
    const memoria = clienteImportacao();

    const resultado = await importarAnunciosMercadoLivre(memoria.client as never, "user-1");

    expect(resultado).toMatchObject({
      ok: true,
      mensagem: "101 anúncios entraram e 0 foram atualizados.",
    });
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
    const client = { from: vi.fn(() => consulta), rpc: vi.fn(async () => ({ data: true, error: null })) };

    await expect(importarAnunciosMercadoLivre(client as never, "user-1")).resolves.toEqual({
      ok: false,
      erro: "Não foi possível importar os anúncios. Tente de novo.",
    });
    expect(client.rpc).not.toHaveBeenCalledWith("importar_anuncio_mercado_livre", expect.anything());
  });
});
