const dataHora = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});
const soData = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });

export type PontoDePartida = {
  /** Última conferência, ou o corte se ela ainda não aconteceu. Nulo: ainda vale a importação. */
  desde: string | null;
  importadaEm: string | null;
};

/** A data da primeira opção: o ponto de onde as vendas serão de fato descontadas. */
export function textoDaPrimeiraOpcao({ desde, importadaEm }: PontoDePartida): {
  titulo: string;
  explicacao: string;
} {
  if (desde) {
    return {
      titulo: `Desde ${dataHora.format(new Date(desde))}`,
      explicacao: "Desconta as vendas que ficaram pendentes. Escolha se você não ajustou as quantidades à mão.",
    };
  }
  return {
    titulo: importadaEm ? `Desde a importação, em ${soData.format(new Date(importadaEm))}` : "Desde a importação",
    explicacao: "Escolha se você não ajustou as quantidades à mão.",
  };
}
