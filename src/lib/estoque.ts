/** Texto do painel: "0 peças em estoque", "1 peça em estoque", "2 peças em estoque". */
export function textoPecasEmEstoque(pecas: number): string {
  return pecas === 1 ? "1 peça em estoque" : `${pecas} peças em estoque`;
}
