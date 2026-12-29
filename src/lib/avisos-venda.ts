import { unidades } from "./pecas";
import type { createClient } from "@/lib/supabase/server";

type Cliente = Awaited<ReturnType<typeof createClient>>;

/** As ações de `eventos_sync` que o vendedor precisa conferir. Quem grava é a baixa automática. */
export const ACOES_DE_AVISO = ["venda_sem_estoque", "venda_cancelada"];

export type AvisoDeVenda = {
  eventoId: string;
  pecaId: string | null;
  titulo: string;
  vendidoEm: string;
  texto: string;
};

export type AvisosDeVenda = {
  /** Os mais recentes, até o limite do sino. */
  lista: AvisoDeVenda[];
  total: number;
};

type Evento = {
  id: string;
  acao: string;
  anuncios: { titulo: string; produtos: { id: string; titulo: string } | null };
  pedidos: { quantidade: number; quantidade_baixada: number; vendido_em: string };
};

const AVISOS_NO_SINO = 20;

function textoDoAviso({ acao, pedidos: { quantidade, quantidade_baixada } }: Evento): string {
  if (acao === "venda_cancelada") {
    return quantidade_baixada > 0
      ? "A venda foi cancelada. Se a peça voltou, acerte o estoque."
      : "A venda foi cancelada. Ela não tinha mexido no estoque.";
  }
  const faltou = quantidade - quantidade_baixada;
  return `${faltou === 1 ? "Faltou" : "Faltaram"} ${unidades(faltou)} no estoque. `
    + "Confira se a peça foi vendida duas vezes ou se você já tinha dado baixa.";
}

/**
 * Vendas do Mercado Livre canceladas ou sem estoque que o vendedor ainda não conferiu.
 * Devolve null quando a consulta falha, para a tela não dizer que está tudo certo.
 */
export async function buscarAvisosDeVenda(supabase: Cliente): Promise<AvisosDeVenda | null> {
  const { data, count, error } = await supabase
    .from("eventos_sync")
    .select(
      "id, acao, anuncios!inner(titulo, produtos(id, titulo)), pedidos!inner(quantidade, quantidade_baixada, vendido_em)",
      { count: "exact" },
    )
    .eq("status", "alerta_manual")
    .in("acao", ACOES_DE_AVISO)
    .order("criado_em", { ascending: false })
    .order("id")
    .limit(AVISOS_NO_SINO)
    .overrideTypes<Evento[], { merge: false }>();
  if (error || !data || count === null) return null;

  return {
    lista: data.map((evento) => ({
      eventoId: evento.id,
      pecaId: evento.anuncios.produtos?.id ?? null,
      // Sem a peça, que pode ter sido excluída, resta o título do anúncio.
      titulo: evento.anuncios.produtos?.titulo ?? evento.anuncios.titulo,
      vendidoEm: evento.pedidos.vendido_em,
      texto: textoDoAviso(evento),
    })),
    total: count,
  };
}
