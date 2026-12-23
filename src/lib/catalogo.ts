/** Preço de venda da peça: o mesmo critério da view valor_estoque. */
export type AnuncioCatalogo = {
  canal: string;
  status: string;
  preco_centavos: number | null;
  atualizado_em?: string | null;
  id_externo?: string | null;
  url?: string | null;
};

export function precoVendaDaPeca(anuncios: AnuncioCatalogo[] | null | undefined): number | null {
  const comPreco = (anuncios ?? []).filter((a) => a.preco_centavos != null);
  if (comPreco.length === 0) return null;
  return [...comPreco].sort((a, b) => {
    const canalA = a.canal === "mercado_livre" ? 0 : 1;
    const canalB = b.canal === "mercado_livre" ? 0 : 1;
    if (canalA !== canalB) return canalA - canalB;
    const statusA = a.status === "ativo" ? 0 : 1;
    const statusB = b.status === "ativo" ? 0 : 1;
    if (statusA !== statusB) return statusA - statusB;
    return String(b.atualizado_em ?? "").localeCompare(String(a.atualizado_em ?? ""));
  })[0].preco_centavos;
}

export function textoUnidades(quantidade: number): string {
  if (quantidade === 1) return "1 unidade";
  return `${quantidade} unidades`;
}

export function textoStatusEstoque(quantidade: number): string {
  return quantidade > 0 ? "Em estoque" : "Sem estoque";
}

export function canaisDaPeca(anuncios: { canal: string }[] | null | undefined): string[] {
  const vistos = new Set<string>();
  const ordem = ["mercado_livre", "enjoei", "amazon"];
  for (const anuncio of anuncios ?? []) vistos.add(anuncio.canal);
  return ordem.filter((canal) => vistos.has(canal));
}
