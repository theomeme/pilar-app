import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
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

    const anuncios = await buscarAnunciosDoVendedor("1001", "token-acesso-simulado");

    expect(fetchMock).not.toHaveBeenCalled();
    expect(anuncios.map((a) => a.status)).toEqual(["ativo", "pausado", "encerrado"]);
    expect(anuncios[0]).toMatchObject({
      id: "MLB1001",
      quantidade: 10,
      precoCentavos: 10000,
    });
    expect(ANUNCIOS_SIMULADOS).toHaveLength(3);
  });

  it("lê /items/bulk, ignora status_code diferente de 200 e segue os outros", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json([
        {
          id: "MLB1",
          status_code: 200,
          body: {
            id: "MLB1",
            title: "Ok",
            price: 10,
            available_quantity: 1,
            status: "active",
            permalink: "https://ml/1",
          },
        },
        { id: "MLB404", status_code: 404, body: { error: "not_found" } },
        {
          id: "MLB2",
          status_code: 200,
          body: {
            id: "MLB2",
            title: "Também ok",
            price: 20,
            available_quantity: 2,
            status: "paused",
            permalink: "https://ml/2",
          },
        },
      ]),
    );
    vi.stubGlobal("fetch", fetchMock);

    const anuncios = await buscarDetalhesAnuncios(["MLB1", "MLB404", "MLB2"], "token");
    expect(anuncios.map((a) => a.id)).toEqual(["MLB1", "MLB2"]);

    const [url] = fetchMock.mock.calls[0] as unknown as [string];
    const endereco = new URL(String(url));
    expect(endereco.origin + endereco.pathname).toBe("https://api.mercadolibre.com/items/bulk");
    expect(endereco.searchParams.get("ids")).toBe("MLB1,MLB404,MLB2");
    expect(endereco.searchParams.get("attributes")).toBe(
      "body.id,body.title,body.price,body.available_quantity,body.status,body.permalink",
    );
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

    await expect(listarIdsAnuncios("99", "token")).resolves.toEqual(["MLB1", "MLB2"]);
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
