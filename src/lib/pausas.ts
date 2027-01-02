import { sincronizacaoLiberada } from "@/lib/sincronizacao/opcoes";
import type { createClient } from "@/lib/supabase/server";

type Cliente = Awaited<ReturnType<typeof createClient>>;

export type EstadoPausa = "manual" | "andamento" | "conferir" | "pausado" | "fora_do_ar" | "informado"
  | "estoque_reposto" | "pausado_com_estoque";

export type PausaPendente = {
  anuncio_id: string;
  peca_id: string;
  titulo: string;
  canal: string;
  url: string | null;
  evento_id: string | null;
  estado: EstadoPausa;
  motivo: string;
  data: string | null;
  acao: boolean;
  informar: boolean;
  tentar: boolean;
  confirmar_loja: boolean;
  reconectar: boolean;
  ainda_ativo: boolean;
};

export type PausasPendentes = { lista: PausaPendente[]; total: number; recentes: PausaPendente[] };

export async function buscarPausasPendentes(supabase: Cliente): Promise<PausasPendentes | null> {
  const { data, error } = await supabase.rpc("consultar_sino_pausas", {
    p_automatica: sincronizacaoLiberada("pausa"),
  });
  return error ? null : data as PausasPendentes | null;
}

export async function buscarPausasDaPeca(supabase: Cliente, pecaId: string, eventoId?: string) {
  const [situacoes, evento] = await Promise.all([
    supabase.rpc("situacoes_pausa", { p_automatica: sincronizacaoLiberada("pausa"), p_user_id: null, p_peca_id: pecaId }),
    eventoId ? supabase.from("eventos_sync").select("anuncio_id")
      .eq("id", eventoId).eq("pausa_produto_id", pecaId).in("acao", ["pausar", "alertar_enjoei", "zerar_estoque"])
      .maybeSingle() : null,
  ]);
  if (situacoes.error || evento?.error) return null;
  return { lista: (situacoes.data ?? []) as PausaPendente[], eventoEncontrado: Boolean(evento?.data), anuncioId: evento?.data?.anuncio_id };
}

export function urlAnuncioSegura(endereco: string | null) {
  try {
    const url = endereco ? new URL(endereco) : null;
    return url && ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}
