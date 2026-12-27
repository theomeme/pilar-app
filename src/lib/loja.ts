export const TAMANHO_NOME_LOJA = 40;

type Usuario = { email?: string; user_metadata?: Record<string, unknown> };

/** O nome da loja fica nos dados do login, no Supabase. Vazio até o vendedor escolher um. */
export function nomeDaLoja(usuario: Usuario): string {
  const nome = usuario.user_metadata?.name;
  return typeof nome === "string" ? nome.trim() : "";
}

/** O que aparece no topo: o nome da loja ou, sem ele, o começo do e-mail. */
export function identificacao(usuario: Usuario): { nome: string; iniciais: string } {
  const nome = nomeDaLoja(usuario) || usuario.email?.split("@")[0] || "Minha conta";
  const iniciais = nome.split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((parte) => parte[0]).join("")
    .toLocaleUpperCase("pt-BR");
  return { nome, iniciais };
}
