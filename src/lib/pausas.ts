import type { createClient } from "@/lib/supabase/server";

type Cliente = Awaited<ReturnType<typeof createClient>>;

export type PausaPendente = {
  anuncioId: string;
  titulo: string;
  canal: string;
  url: string | null;
};

export type PausasPendentes = {
  /** As mais recentes, até o limite do sino. */
  lista: PausaPendente[];
  total: number;
};

type AnuncioAtivo = { id: string; canal: string; url: string | null; produtos: { titulo: string } };

// O sino carrega em toda tela. Conforme o vendedor confirma, os próximos entram na lista.
const PAUSAS_NO_SINO = 20;

/**
 * Anúncios ativos de peças sem estoque, da venda mais recente para a mais antiga.
 * Vem do estado, e não de eventos_sync: se a reimportação achar o anúncio ainda
 * ativo no canal, o aviso volta sozinho.
 * Devolve null quando a consulta falha, para a tela não dizer que está tudo certo.
 */
export async function buscarPausasPendentes(supabase: Cliente): Promise<PausasPendentes | null> {
  const { data, count, error } = await supabase
    .from("anuncios")
    // A ordem só enxerga as colunas da peça que vêm no select: sem `atualizado_em`, a API recusa a consulta.
    .select("id, canal, url, produtos!inner(titulo, atualizado_em)", { count: "exact" })
    .eq("status", "ativo")
    .eq("produtos.quantidade", 0)
    .order("produtos(atualizado_em)", { ascending: false })
    .order("id")
    .limit(PAUSAS_NO_SINO)
    .overrideTypes<AnuncioAtivo[], { merge: false }>();
  if (error || !data || count === null) return null;

  return {
    lista: data.map(({ id, canal, url, produtos }) => ({ anuncioId: id, titulo: produtos.titulo, canal, url })),
    total: count,
  };
}

export type SituacaoPausa = {
  anuncio_id: string;
  resultado: "pausado_pelo_pilar" | "ja_fora_do_ar" | "confirmado_manualmente" | "pausado_apos_reposicao" | null;
  erro: string | null;
  pendente: boolean;
  automatica: boolean;
  reenviavel: boolean;
};

export async function buscarSituacoesDePausa(supabase: Cliente, pecaId: string) {
  const { data, error } = await supabase.rpc("situacao_pausa_peca", { p_produto_id: pecaId });
  return error ? null : data as SituacaoPausa[];
}
