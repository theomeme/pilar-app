import { paraCentavos } from "./dinheiro";

/** Aceita só HTTPS em enjoei.com.br ou subdomínio real (ex.: www). */
export function hostEnjoeiPermitido(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === "enjoei.com.br" || host.endsWith(".enjoei.com.br");
}

export function lerLinkEnjoei(formData: FormData): string | null | { erro: string } {
  const url = String(formData.get("enjoei") ?? "").trim();
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || !hostEnjoeiPermitido(u.hostname)) {
      return { erro: "O link precisa ser HTTPS de enjoei.com.br." };
    }
    return u.toString();
  } catch {
    return { erro: "Link do Enjoei inválido." };
  }
}

/** Link e preço do anúncio. O preço fica no anúncio, então sem link não há onde guardar. */
export function lerAnuncioEnjoei(
  formData: FormData,
): { url: string | null; precoCentavos: number | null } | { erro: string } {
  const url = lerLinkEnjoei(formData);
  if (url && typeof url === "object") return url;

  const preco = String(formData.get("preco_enjoei") ?? "").trim();
  if (!preco) return { url, precoCentavos: null };

  const precoCentavos = paraCentavos(preco);
  if (!precoCentavos) return { erro: "Preço inválido. Use por exemplo 89,90." };
  if (!url) return { erro: "Cole o link do anúncio do Enjoei para salvar o preço." };
  return { url, precoCentavos };
}
