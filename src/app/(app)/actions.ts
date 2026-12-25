"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type EstadoPausa = { erro?: string; ok?: string } | undefined;

export async function confirmarPausa(anuncioId: string): Promise<EstadoPausa> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase.rpc("confirmar_pausa_manual", { p_anuncio_id: anuncioId });
  if (error) return { erro: "Não foi possível confirmar a pausa. Tente de novo." };

  // O sino fica no layout, então aparece em todas as telas.
  revalidatePath("/", "layout");
  return { ok: "Anúncio marcado como pausado." };
}
