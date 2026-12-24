export const COOKIE_TEMA = "pilar_tema";
export const VALIDADE_TEMA_S = 60 * 60 * 24 * 365;

export const TEMAS = ["sistema", "claro", "escuro"] as const;

export type Tema = (typeof TEMAS)[number];

export function lerTema(valor: string | undefined): Tema {
  return TEMAS.find((tema) => tema === valor) ?? "sistema";
}
