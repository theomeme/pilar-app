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

/** Linha do painel quando alguma peça com estoque não tem anúncio ativo. */
export function textoPecasPausadas(pecas: number): string {
  return pecas === 1 ? "1 peça pausada fora do total" : `${pecas} peças pausadas fora do total`;
}

export function textoImportacao(entraram: number, atualizados: number, deFora = 0): string {
  const entrada = entraram === 1 ? "1 anúncio entrou" : `${entraram} anúncios entraram`;
  const atualizacao =
    atualizados === 1 ? "1 foi atualizado" : `${atualizados} foram atualizados`;
  const resultado = `${entrada} e ${atualizacao}.`;
  if (deFora === 0) return resultado;
  const sobra = deFora === 1 ? "1 ficou de fora" : `${deFora} ficaram de fora`;
  return `${resultado} ${sobra}. Tente importar de novo.`;
}
