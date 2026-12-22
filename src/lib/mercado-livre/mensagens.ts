export const MENSAGEM_OPERADOR =
  "Entre com a conta principal do Mercado Livre, não com um colaborador.";

export const MENSAGENS_ML: Record<string, string> = {
  estado: "Não foi possível confirmar a conexão. Tente de novo.",
  cancelado: "A conexão com o Mercado Livre foi cancelada.",
  operador: MENSAGEM_OPERADOR,
  falha: "Não foi possível conectar o Mercado Livre. Tente de novo.",
  reconectar: "Conecte o Mercado Livre de novo.",
  config: "A conexão com o Mercado Livre ainda não está configurada.",
  desconectar: "Não foi possível desconectar o Mercado Livre.",
};

export function mensagemMl(codigo: string | undefined): string | null {
  if (!codigo) return null;
  return MENSAGENS_ML[codigo] ?? MENSAGENS_ML.falha;
}
