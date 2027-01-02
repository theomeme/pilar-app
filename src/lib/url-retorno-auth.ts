/** No Preview, usa o host da branch. Fora dele, usa a origem configurada do Pilar. */
export function origemDoSite(): string {
  if (process.env.VERCEL_ENV === "preview") {
    const hostPreview = process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL;
    return `https://${hostPreview}`;
  }
  return String(process.env.NEXT_PUBLIC_SITE_URL);
}

export function urlRetornoAuth(): string {
  return `${origemDoSite()}/auth/callback`;
}
