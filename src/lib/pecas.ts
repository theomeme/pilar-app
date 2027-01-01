import type { Canal } from "./anuncio";

export const CAMPOS_PECA = "id, titulo, sku, quantidade, custo_centavos, anuncios(canal, status, preco_centavos, foto_url, atualizado_em)";

export type PecaCatalogo = {
  id: string;
  titulo: string;
  sku: string | null;
  quantidade: number;
  custo_centavos: number;
  anuncios: {
    canal: Canal;
    status: string;
    preco_centavos: number | null;
    foto_url: string | null;
    atualizado_em: string;
  }[];
};

/** Só o Mercado Livre manda foto. Sem ela, a tela mostra um ícone. */
export function fotoDaPeca(anuncios: { foto_url: string | null }[]): string | null {
  return anuncios.find(({ foto_url }) => foto_url)?.foto_url ?? null;
}

export function precoDaPeca(anuncios: PecaCatalogo["anuncios"]): number | null {
  const comPreco = anuncios.filter((anuncio) => anuncio.preco_centavos !== null);
  // Mesma prioridade da visão valor_estoque.
  comPreco.sort((a, b) =>
    Number(b.status === "ativo") - Number(a.status === "ativo")
    || Number(b.canal === "mercado_livre") - Number(a.canal === "mercado_livre")
    || Date.parse(b.atualizado_em) - Date.parse(a.atualizado_em),
  );
  return comPreco[0]?.preco_centavos ?? null;
}

export function unidades(quantidade: number): string {
  return `${quantidade} ${quantidade === 1 ? "unidade" : "unidades"}`;
}
