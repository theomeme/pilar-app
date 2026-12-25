import { isCanal, type Canal } from "./anuncio";

export const STATUS_CATALOGO = [
  { valor: "todas", rotulo: "Todas" },
  { valor: "em-estoque", rotulo: "Em estoque" },
  { valor: "sem-estoque", rotulo: "Sem estoque" },
  { valor: "sem-preco", rotulo: "Sem preço" },
] as const;

export const TAMANHOS = [8, 16, 32];
export type StatusCatalogo = typeof STATUS_CATALOGO[number]["valor"];

export type FiltrosPecas = {
  busca: string;
  canal: Canal | "";
  status: StatusCatalogo;
  ordem: "recentes" | "titulo";
  pagina: number;
  tamanho: number;
};

export function lerFiltros(parametros: Record<string, string | string[] | undefined>): FiltrosPecas {
  const { busca, canal, status, ordem, pagina, tamanho } = parametros;
  const numero = Number(pagina);
  return {
    busca: typeof busca === "string" ? busca.trim().slice(0, 160) : "",
    canal: typeof canal === "string" && isCanal(canal) ? canal : "",
    status: STATUS_CATALOGO.find(({ valor }) => valor === status)?.valor ?? "todas",
    ordem: ordem === "titulo" ? "titulo" : "recentes",
    pagina: Number.isSafeInteger(numero) && numero > 0 && numero <= 1_000_000 ? numero : 1,
    tamanho: TAMANHOS.find((opcao) => opcao === Number(tamanho)) ?? TAMANHOS[0],
  };
}

export function urlPecas(filtros: Partial<FiltrosPecas> = {}): string {
  const parametros = new URLSearchParams();
  if (filtros.busca) parametros.set("busca", filtros.busca);
  if (filtros.canal) parametros.set("canal", filtros.canal);
  if (filtros.status && filtros.status !== "todas") parametros.set("status", filtros.status);
  if (filtros.ordem && filtros.ordem !== "recentes") parametros.set("ordem", filtros.ordem);
  if (filtros.pagina && filtros.pagina !== 1) parametros.set("pagina", String(filtros.pagina));
  if (filtros.tamanho && filtros.tamanho !== TAMANHOS[0]) parametros.set("tamanho", String(filtros.tamanho));

  const query = parametros.toString();
  return query ? `/pecas?${query}` : "/pecas";
}
