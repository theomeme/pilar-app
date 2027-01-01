import { ErroMercadoLivre } from "@/lib/mercado-livre/oauth";

/** O que vai para o log e para `ultimo_erro`. Só o código: a mensagem pode trazer dado pessoal ou token. */
export function codigoDoErro(erro: unknown): string {
  if (erro instanceof ErroMercadoLivre) return erro.codigo;
  return erro instanceof Error ? erro.name : "desconhecido";
}

export const erroDoBanco = ({ code }: { code: string }) => new ErroMercadoLivre(`banco_${code || "sem_resposta"}`);
