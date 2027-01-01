export type OpcaoSincronizacao = "vendas" | "pausa";

/** Só o valor `1` libera a opção no ambiente. Sem ele, ela não aparece em Canais nem roda. */
export function sincronizacaoLiberada(opcao: OpcaoSincronizacao): boolean {
  return (opcao === "vendas" ? process.env.SYNC_VENDAS : process.env.SYNC_PAUSA) === "1";
}
