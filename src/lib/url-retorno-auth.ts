/**
 * Monta o endereço de retorno do link mágico.
 * No Preview da Vercel cada PR tem um host próprio, então o retorno usa a URL
 * da branch (ou a URL do deploy, se a da branch estiver vazia). Fora do Preview
 * — produção e ambiente local — continua valendo NEXT_PUBLIC_SITE_URL.
 * Não usa o cabeçalho Host da requisição.
 */
export function urlRetornoAuth(): string {
  if (process.env.VERCEL_ENV === "preview") {
    const hostPreview = process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL;
    return `https://${hostPreview}/auth/callback`;
  }

  return `${process.env.NEXT_PUBLIC_SITE_URL}/auth/callback`;
}
