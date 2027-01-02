import type { StatusAnuncio } from "@/lib/anuncio";
import { ANUNCIOS_SIMULADOS, anuncioSimulado } from "./mock";
import { ErroMercadoLivre, modoSimulado } from "./oauth";

export const URL_API_ML = "https://api.mercadolibre.com";
export const TAMANHO_LOTE_ML = 20;
export const LIMITE_BUSCA_ML = 100;
export const LIMITE_OFFSET_ML = 1000;

export type AnuncioMl = {
  id: string;
  titulo: string;
  precoCentavos: number | null;
  quantidade: number;
  status: StatusAnuncio;
  url: string | null;
  fotoUrl: string | null;
  statusBruto: string | null;
  vendedorId: string | null;
  observadoEm: string;
};

type ItemBruto = {
  id?: unknown;
  title?: unknown;
  seller_id?: unknown;
  price?: unknown;
  available_quantity?: unknown;
  status?: unknown;
  permalink?: unknown;
  thumbnail?: unknown;
  secure_thumbnail?: unknown;
};

/** Preço do Mercado Livre chega em reais. Não use paraCentavos(): o ponto não é milhar. */
export function precoMlParaCentavos(preco: unknown): number | null {
  if (typeof preco !== "number" || !Number.isFinite(preco) || preco < 0) return null;
  return Math.round(preco * 100);
}

export function statusMl(status: unknown): StatusAnuncio {
  if (status === "active") return "ativo";
  if (status === "paused") return "pausado";
  return "encerrado";
}

function quantidadeMl(valor: unknown): number {
  if (typeof valor !== "number" || !Number.isFinite(valor) || valor < 0) return 0;
  return Math.trunc(valor);
}

/** Miniatura do anúncio, só dos servidores de imagem do Mercado Livre, que a CSP libera. */
function fotoMl(item: ItemBruto): string | null {
  const endereco = item.secure_thumbnail || item.thumbnail;
  if (typeof endereco !== "string") return null;
  try {
    const url = new URL(endereco);
    if (!url.hostname.endsWith(".mlstatic.com")) return null;
    url.protocol = "https:";
    return url.toString();
  } catch {
    return null;
  }
}

export function anuncioDeItem(item: ItemBruto, observadoEm = new Date().toISOString()): AnuncioMl | null {
  if (typeof item.id !== "string" || !item.id) return null;
  const titulo = typeof item.title === "string" ? item.title.trim() : "";
  if (!titulo) return null;
  return {
    id: item.id,
    titulo,
    precoCentavos: precoMlParaCentavos(item.price),
    quantidade: quantidadeMl(item.available_quantity),
    status: statusMl(item.status),
    statusBruto: typeof item.status === "string" ? item.status : null,
    vendedorId: typeof item.seller_id === "number" || typeof item.seller_id === "string" ? String(item.seller_id) : null,
    observadoEm,
    url: typeof item.permalink === "string" && item.permalink ? item.permalink : null,
    fotoUrl: fotoMl(item),
  };
}

async function lerJson(resposta: Response): Promise<unknown> {
  try {
    return await resposta.json();
  } catch {
    return null;
  }
}

async function getMl(url: string, accessToken: string): Promise<unknown> {
  const resposta = await fetch(url, {
    headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" },
  });
  const json = await lerJson(resposta);
  if (!resposta.ok) throw new ErroMercadoLivre("falha");
  return json;
}

function idsDe(corpo: unknown): { ids: string[]; total: number; scrollId: string | null } {
  if (!corpo || typeof corpo !== "object") throw new ErroMercadoLivre("falha");
  const dados = corpo as Record<string, unknown>;
  const results = Array.isArray(dados.results) ? dados.results : [];
  const ids = results.filter((id): id is string => typeof id === "string" && id.length > 0);
  const paging =
    dados.paging && typeof dados.paging === "object"
      ? (dados.paging as Record<string, unknown>)
      : {};
  const total = typeof paging.total === "number" ? paging.total : ids.length;
  const scrollId = typeof dados.scroll_id === "string" && dados.scroll_id ? dados.scroll_id : null;
  return { ids, total, scrollId };
}

/** `total` é quantos anúncios o Mercado Livre diz que a conta tem, para comparar com os ids que vieram. */
type Busca = { ids: string[]; total: number };

async function listarIdsPorOffset(idExterno: string, accessToken: string): Promise<Busca> {
  const ids: string[] = [];
  let offset = 0;
  let total = Infinity;

  while (offset < total && offset < LIMITE_OFFSET_ML) {
    const url = new URL(`${URL_API_ML}/users/${encodeURIComponent(idExterno)}/items/search`);
    url.searchParams.set("limit", String(LIMITE_BUSCA_ML));
    url.searchParams.set("offset", String(offset));
    const pagina = idsDe(await getMl(url.toString(), accessToken));
    total = pagina.total;
    if (total > LIMITE_OFFSET_ML) return listarIdsPorScan(idExterno, accessToken);
    ids.push(...pagina.ids);
    if (pagina.ids.length === 0) break;
    offset += pagina.ids.length;
  }

  return { ids, total };
}

async function listarIdsPorScan(idExterno: string, accessToken: string): Promise<Busca> {
  const ids: string[] = [];
  let total = 0;
  let scrollId: string | null = null;
  let primeira = true;

  while (primeira || scrollId) {
    const url = new URL(`${URL_API_ML}/users/${encodeURIComponent(idExterno)}/items/search`);
    url.searchParams.set("search_type", "scan");
    if (scrollId) url.searchParams.set("scroll_id", scrollId);
    const pagina = idsDe(await getMl(url.toString(), accessToken));
    ids.push(...pagina.ids);
    total = Math.max(total, pagina.total);
    scrollId = pagina.scrollId;
    primeira = false;
    if (!scrollId) break;
  }

  return { ids, total };
}

export async function listarIdsAnuncios(idExterno: string, accessToken: string): Promise<Busca> {
  if (modoSimulado()) return { ids: ANUNCIOS_SIMULADOS.map(({ id }) => id), total: ANUNCIOS_SIMULADOS.length };
  return listarIdsPorOffset(idExterno, accessToken);
}

function itensDoLote(corpo: unknown, observadoEm: string): AnuncioMl[] {
  if (!Array.isArray(corpo)) throw new ErroMercadoLivre("falha");
  const anuncios: AnuncioMl[] = [];
  for (const entrada of corpo) {
    if (!entrada || typeof entrada !== "object") continue;
    const item = entrada as Record<string, unknown>;
    // Com o filtro body.*, a API não manda status_code e um item com erro chega vazio.
    if (!item.body || typeof item.body !== "object") continue;
    const anuncio = anuncioDeItem(item.body as ItemBruto, observadoEm);
    if (anuncio) anuncios.push(anuncio);
  }
  return anuncios;
}

export async function buscarDetalhesAnuncios(
  ids: string[],
  accessToken: string,
): Promise<AnuncioMl[]> {
  if (modoSimulado()) {
    const pedidos = new Set(ids);
    return ANUNCIOS_SIMULADOS.filter((anuncio) => pedidos.has(anuncio.id))
      .map(({ id }) => anuncioDeItem(anuncioSimulado(id)!))
      .filter((anuncio): anuncio is AnuncioMl => anuncio !== null);
  }

  const anuncios: AnuncioMl[] = [];
  for (let i = 0; i < ids.length; i += TAMANHO_LOTE_ML) {
    const lote = ids.slice(i, i + TAMANHO_LOTE_ML);
    const url = new URL(`${URL_API_ML}/items/bulk`);
    url.searchParams.set("ids", lote.join(","));
    url.searchParams.set(
      "attributes",
      "body.id,body.seller_id,body.title,body.price,body.available_quantity,body.status,body.permalink,body.thumbnail,body.secure_thumbnail",
    );
    const observadoEm = new Date().toISOString();
    anuncios.push(...itensDoLote(await getMl(url.toString(), accessToken), observadoEm));
  }
  return anuncios;
}

export async function buscarAnunciosDoVendedor(
  idExterno: string,
  accessToken: string,
): Promise<{ total: number; encontrados: number; anuncios: AnuncioMl[] }> {
  const busca = await listarIdsAnuncios(idExterno, accessToken);
  // Se a loja muda durante a busca, um id pode repetir em outra página.
  const ids = [...new Set(busca.ids)];
  return { total: busca.total, encontrados: ids.length, anuncios: await buscarDetalhesAnuncios(ids, accessToken) };
}
