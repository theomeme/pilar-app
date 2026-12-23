"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { importarAnunciosMercadoLivre } from "@/lib/mercado-livre/importacao";

export type EstadoCanal = { erro?: string; ok?: string } | undefined;

export async function desconectarMercadoLivre(): Promise<EstadoCanal> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase
    .from("contas_canal")
    .delete()
    .eq("user_id", user.id)
    .eq("canal", "mercado_livre");

  if (error) return { erro: "Não foi possível desconectar o Mercado Livre." };

  revalidatePath("/painel");
  revalidatePath("/canais");
  return { ok: "Mercado Livre desconectado." };
}

export async function importarAnuncios(): Promise<EstadoCanal> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const resultado = await importarAnunciosMercadoLivre(supabase, user.id);
  if (!resultado.ok) return { erro: resultado.erro };

  revalidatePath("/painel");
  revalidatePath("/pecas");
  revalidatePath("/canais");
  return { ok: resultado.mensagem };
}
