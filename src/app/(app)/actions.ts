"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sincronizacaoLiberada } from "@/lib/sincronizacao/opcoes";
import { TAMANHO_NOME_LOJA } from "@/lib/loja";
import { createClient } from "@/lib/supabase/server";

export type EstadoAviso = { erro?: string; ok?: string } | undefined;
export type EstadoNome = { erro?: string; ok?: string } | undefined;

export async function confirmarPausa(anuncioId: string): Promise<EstadoAviso> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase.rpc("confirmar_pausa_manual", { p_anuncio_id: anuncioId });
  if (error) return {
    erro: error.message.includes("pausa_em_andamento")
      ? "O Pilar está conferindo a pausa. Aguarde um instante e tente de novo."
      : "Não foi possível confirmar a pausa. Tente de novo.",
  };

  // O sino fica no layout, então aparece em todas as telas.
  revalidatePath("/", "layout");
  return { ok: "Anúncio marcado como pausado." };
}

export async function reenviarPausa(anuncioId: string): Promise<EstadoAviso> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  if (!sincronizacaoLiberada("pausa")) return { erro: "A pausa automática está indisponível." };
  const { error } = await supabase.rpc("reenviar_pausa", { p_anuncio_id: anuncioId });
  if (error) return { erro: "Não foi possível agendar. Confira a conexão com a loja em Canais." };

  revalidatePath("/", "layout");
  return { ok: "Nova tentativa agendada." };
}

/** Tira do sino um aviso de venda. O evento continua no histórico. */
export async function confirmarAvisoDeVenda(eventoId: string): Promise<EstadoAviso> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase.rpc("confirmar_aviso_venda", { p_evento_id: eventoId });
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
