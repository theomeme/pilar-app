/**
 * Só o servidor fala com o Supabase, então nenhum script da página precisa ler a sessão.
 * Em produção o cookie só viaja por HTTPS.
 */
export const cookieSessao = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
};
