import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiFalsa, itemFalso } from "@/testes/mercado-livre-falso";
import {
  anuncioDeItem,
  buscarAnunciosDoVendedor,
  buscarDetalhesAnuncios,
  listarIdsAnuncios,
  precoMlParaCentavos,
  statusMl,
} from "./anuncios";
import { ANUNCIOS_SIMULADOS } from "./mock";

describe("anúncios do Mercado Livre", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.stubEnv("ML_MOCK", "");
    vi.stubEnv("VERCEL_ENV", "");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("converte o preço 35.9 em 3590 centavos", () => {
    expect(precoMlParaCentavos(35.9)).toBe(3590);
    expect(precoMlParaCentavos(100)).toBe(10000);
  });

  it("mapeia active, paused e qualquer outro status", () => {
    expect(statusMl("active")).toBe("ativo");
    expect(statusMl("paused")).toBe("pausado");
    expect(statusMl("closed")).toBe("encerrado");
    expect(statusMl("under_review")).toBe("encerrado");
  });

  it("no modo simulado devolve ativo, pausado e encerrado sem chamar o Mercado Livre", async () => {
    vi.stubEnv("ML_MOCK", "1");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const { total, encontrados, anuncios } = await buscarAnunciosDoVendedor("1001", "token-acesso-simulado");

    expect(fetchMock).not.toHaveBeenCalled();
    expect([total, encontrados]).toEqual([3, 3]);
    expect(anuncios.map((a) => a.status)).toEqual(["ativo", "pausado", "encerrado"]);
    expect(anuncios[0]).toMatchObject({
      id: "MLB1001",
      quantidade: 10,
      precoCentavos: 10000,
    });
    expect(ANUNCIOS_SIMULADOS).toHaveLength(3);
  });

  it("lê os anúncios do lote e deixa de fora só o que o Mercado Livre não encontrou", async () => {
    vi.stubGlobal("fetch", vi.fn(apiFalsa([itemFalso(1), itemFalso(2, { status: "paused" })])));

    const anuncios = await buscarDetalhesAnuncios(["MLB1", "MLB404", "MLB2"], "token");

    expect(anuncios).toEqual([
      {
        id: "MLB1",
        titulo: "Peça 1",
        precoCentavos: 1000,
        quantidade: 1,
        status: "ativo",
        url: "https://produto.mercadolivre.com.br/MLB1",
        fotoUrl: "https://http2.mlstatic.com/D_MLB1-I.jpg",
        statusBruto: "active",
        vendedorId: null,
        observadoEm: expect.any(String),
      },
      expect.objectContaining({ id: "MLB2", status: "pausado" }),
    ]);
  });

  it.each([
    ["a versão HTTPS", { secure_thumbnail: "https://http2.mlstatic.com/D_1-I.jpg", thumbnail: "http://http2.mlstatic.com/D_1-I.jpg" }, "https://http2.mlstatic.com/D_1-I.jpg"],
    ["a HTTP como HTTPS, se só ela vier", { secure_thumbnail: "", thumbnail: "http://http2.mlstatic.com/D_1-I.jpg" }, "https://http2.mlstatic.com/D_1-I.jpg"],
    ["nada de outro servidor", { secure_thumbnail: "https://mlstatic.com.exemplo.com/D_1-I.jpg" }, null],
    ["nada quando o anúncio não tem foto", { secure_thumbnail: "", thumbnail: "" }, null],
    ["nada quando o endereço é inválido", { thumbnail: "sem-foto" }, null],
  ])("da foto guarda %s", (_, item, esperado) => {
    expect(anuncioDeItem({ id: "MLB1", title: "Peça", ...item })?.fotoUrl).toBe(esperado);
  });

  it("usa search_type=scan quando o total passa de 1000", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      const endereco = String(url);
      if (endereco.includes("search_type=scan") && endereco.includes("scroll_id=abc")) {
        return Response.json({ results: ["MLB2"], paging: { total: 1001 }, scroll_id: null });
      }
      if (endereco.includes("search_type=scan")) {
        return Response.json({ results: ["MLB1"], paging: { total: 1001 }, scroll_id: "abc" });
      }
      return Response.json({ results: ["MLB1"], paging: { total: 1001, offset: 0, limit: 100 } });
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(listarIdsAnuncios("99", "token")).resolves.toEqual({ ids: ["MLB1", "MLB2"], total: 1001 });
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("search_type=scan"))).toBe(true);
  });

  it("não inclui o token na URL da busca", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({ results: [], paging: { total: 0 } }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await listarIdsAnuncios("99", "token-secreto");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).not.toContain("token-secreto");
    expect(JSON.stringify(init.headers)).toContain("token-secreto");
  });
});
