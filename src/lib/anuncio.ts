export const CANAIS = ["mercado_livre", "amazon", "enjoei"] as const;
export type Canal = (typeof CANAIS)[number];

/** Ordena por canal como em CANAIS. O banco devolve os anúncios em qualquer ordem. */
export function porCanal(a: { canal: string }, b: { canal: string }): number {
  const ordem: readonly string[] = CANAIS;
  return ordem.indexOf(a.canal) - ordem.indexOf(b.canal);
}

export const STATUS_ANUNCIO = ["ativo", "pausado", "encerrado"] as const;
export type StatusAnuncio = (typeof STATUS_ANUNCIO)[number];

const NOMES_CANAL: Record<Canal, string> = {
  mercado_livre: "Mercado Livre",
  amazon: "Amazon",
  enjoei: "Enjoei",
};

const NOMES_STATUS: Record<StatusAnuncio, string> = {
  ativo: "Ativo",
  pausado: "Pausado",
  encerrado: "Encerrado",
};

export function isCanal(valor: string): valor is Canal {
  return (CANAIS as readonly string[]).includes(valor);
}

export function isStatusAnuncio(valor: string): valor is StatusAnuncio {
  return (STATUS_ANUNCIO as readonly string[]).includes(valor);
}

export function nomeCanal(canal: string): string {
  return isCanal(canal) ? NOMES_CANAL[canal] : canal;
}

export function nomeStatusAnuncio(status: string): string {
  return isStatusAnuncio(status) ? NOMES_STATUS[status] : status;
}
