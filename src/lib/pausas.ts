import type { createClient } from "@/lib/supabase/server";

type Cliente = Awaited<ReturnType<typeof createClient>>;

export type PausaPendente = {
  anuncioId: string;
  titulo: string;
  canal: string;
  url: string | null;
};

/**
 * Anúncios ativos de peças sem estoque, da venda mais recente para a mais antiga.
 * Vem do estado, e não de eventos_sync: se a reimportação achar o anúncio ainda
 * ativo no canal, o aviso volta sozinho.
 * Devolve null quando a consulta falha, para a tela não dizer que está tudo certo.
 */
export async function buscarPausasPendentes(supabase: Cliente): Promise<PausaPendente[] | null> {
  const { data, error } = await supabase
    .from("produtos")
    .select("titulo, anuncios!inner(id, canal, url)")
    .eq("quantidade", 0)
    .eq("anuncios.status", "ativo")
    .order("atualizado_em", { ascending: false });
  if (error || !data) return null;

  return data.flatMap(({ titulo, anuncios }) =>
    anuncios.map(({ id, canal, url }) => ({ anuncioId: id, titulo, canal, url })));
}
