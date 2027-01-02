const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const ID = new RegExp(`^${UUID}$`, "i");
const DESTINO = new RegExp(`^/pecas/${UUID}\\?pausa=${UUID}$`, "i");

export const COOKIE_DESTINO_PAUSA = "pilar_destino_pausa";

export function idDePausa(valor: unknown): valor is string {
  return typeof valor === "string" && ID.test(valor);
}

export function destinoPausa(valor: unknown): string | undefined {
  return typeof valor === "string" && DESTINO.test(valor) ? valor : undefined;
}

export function urlLoginPausa(destino?: string, parametros?: Record<string, string>): string {
  const query = new URLSearchParams(parametros);
  if (destino) query.set("voltar", destino);
  return query.size ? `/login?${query}` : "/login";
}
