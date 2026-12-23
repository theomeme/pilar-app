/** Texto do painel: "0 peças em estoque", "1 peça em estoque", "2 peças em estoque". */
export function textoPecasEmEstoque(pecas: number): string {
  return pecas === 1 ? "1 peça em estoque" : `${pecas} peças em estoque`;
}

/** Linha do painel quando alguma peça não tem preço de venda. */
export function textoPecasSemPreco(pecas: number): string {
  return pecas === 1
    ? "1 peça ficou de fora do total."
    : `${pecas} peças ficaram de fora do total.`;
}

/** Resultado da importação: quantos anúncios entraram e quantos foram atualizados. */
export function textoImportacao(entraram: number, atualizados: number): string {
  const entrada = entraram === 1 ? "1 anúncio entrou" : `${entraram} anúncios entraram`;
  const atualizacao =
    atualizados === 1 ? "1 foi atualizado" : `${atualizados} foram atualizados`;
  return `${entrada} e ${atualizacao}.`;
}
