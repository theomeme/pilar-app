import { isIP } from "node:net";

type CabecalhosIp = {
  get(nome: string): string | null;
};

/**
 * IP do vendedor a partir dos cabeçalhos da Vercel.
 * Prefere `x-real-ip`; na falta dele, usa o primeiro valor de `x-forwarded-for`.
 * Valor inválido não é encaminhado.
 */
export function ipDoVendedor(cabecalhos: CabecalhosIp): string | null {
  const real = cabecalhos.get("x-real-ip")?.trim() ?? "";
  const encaminhado = cabecalhos.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  const candidato = real || encaminhado;
  return candidato && isIP(candidato) ? candidato : null;
}
