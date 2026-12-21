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
