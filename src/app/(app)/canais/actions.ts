"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { modoSimulado } from "@/lib/mercado-livre/oauth";
import type { OpcaoSincronizacao } from "@/lib/sincronizacao/opcoes";
import { processarSincronizacao } from "@/lib/sincronizacao/processar";
import { processarPedido } from "@/lib/sincronizacao/vendas";
import { createClient } from "@/lib/supabase/server";
import type { EstadoCanal } from "../painel/actions";

async function vendedorLogado() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

export async function configurarSincronizacao(opcao: OpcaoSincronizacao, ligar: boolean): Promise<EstadoCanal> {
  const { supabase } = await vendedorLogado();

  const { error } = await supabase.rpc(
    "configurar_sincronizacao",
    opcao === "vendas" ? { p_vendas: ligar } : { p_pausa: ligar },
  );
  if (error) return { erro: "Não foi possível salvar. Tente de novo." };

  revalidatePath("/canais");
  return { ok: ligar ? "Ligada." : "Desligada." };
}

/** Só no Mercado Livre simulado, que não tem agendamento. */
export async function sincronizarAgora(): Promise<EstadoCanal> {
  const { user } = await vendedorLogado();
  const erro = "Não foi possível sincronizar. Tente de novo.";
  if (!modoSimulado()) return { erro };

  try {
    const { falhas } = await processarSincronizacao({ userId: user.id });
    if (falhas > 0) return { erro };
  } catch {
    return { erro };
  }

  revalidatePath("/", "layout");
  return { ok: "Sincronização concluída." };
}

/** Só no Mercado Livre simulado: uma jaqueta do MLB1001, vendida e paga agora. */
export async function simularVenda(): Promise<EstadoCanal> {
  const { user } = await vendedorLogado();
  const erro = "Não foi possível simular a venda. Tente de novo.";
  if (!modoSimulado()) return { erro };

  try {
    const { vendas, falhas } = await processarPedido(String(Date.now()), { userId: user.id });
    if (falhas > 0) return { erro };
    if (vendas === 0) return { erro: "Nada mudou. Importe os anúncios e ligue a baixa automática antes." };
  } catch {
    return { erro };
  }

  revalidatePath("/", "layout");
  return { ok: "Venda simulada." };
}
