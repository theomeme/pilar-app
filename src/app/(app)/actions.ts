"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ACOES_DE_AVISO } from "@/lib/avisos-venda";
import { sincronizacaoLiberada } from "@/lib/sincronizacao/opcoes";
import { TAMANHO_NOME_LOJA } from "@/lib/loja";
import { createClient } from "@/lib/supabase/server";

export type EstadoAviso = { erro?: string; ok?: string } | undefined;
export type EstadoNome = { erro?: string; ok?: string } | undefined;

export async function confirmarPausa(anuncioId: string, eventoId?: string): Promise<EstadoAviso> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase.rpc("confirmar_pausa_manual", { p_anuncio_id: anuncioId, ...(eventoId && { p_evento_id: eventoId }) });
  if (error) return { erro: "Não foi possível confirmar a pausa. Tente de novo." };

  // O sino fica no layout, então aparece em todas as telas.
  revalidatePath("/", "layout");
  return { ok: "Anúncio marcado como pausado." };
}

export async function tentarPausa(eventoId: string, confirmarLoja: boolean): Promise<EstadoAviso> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (!sincronizacaoLiberada("pausa")) return { erro: "A pausa automática está desligada." };

  const { error } = await supabase.rpc("tentar_pausa_novamente", {
    p_evento_id: eventoId, p_confirmar_loja: confirmarLoja === true,
  });
  if (error) return { erro: "Não foi possível reagendar. Confira se a peça continua sem estoque e se a loja está vinculada." };
  revalidatePath("/", "layout");
  return { ok: "Pausa reagendada." };
}

/** Tira do sino um aviso de venda. O evento continua no histórico. */
export async function confirmarAvisoDeVenda(eventoId: string): Promise<EstadoAviso> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase
    .from("eventos_sync")
    .update({ status: "ok", concluido_em: new Date().toISOString() })
    .eq("id", eventoId)
    .eq("user_id", user.id)
    .eq("status", "alerta_manual")
    .in("acao", ACOES_DE_AVISO);
  if (error) return { erro: "Não foi possível salvar. Tente de novo." };

  revalidatePath("/", "layout");
  return { ok: "Aviso conferido." };
}

export async function salvarNomeDaLoja(_: EstadoNome, formData: FormData): Promise<EstadoNome> {
  const nome = String(formData.get("nome") ?? "").trim().replace(/\s+/g, " ");
  if (nome.length > TAMANHO_NOME_LOJA) return { erro: `Use até ${TAMANHO_NOME_LOJA} letras no nome da loja.` };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase.auth.updateUser({ data: { name: nome } });
  if (error) return { erro: "Não foi possível salvar o nome da loja. Tente de novo." };

  // O nome fica no layout, então aparece em todas as telas.
  revalidatePath("/", "layout");
  return { ok: "Nome salvo." };
}
