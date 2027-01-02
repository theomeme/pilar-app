"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE_VENDA_SIMULADA, lerVendaSimulada } from "@/lib/mercado-livre/mock";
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
  if (opcao === "vendas" && ligar) return { erro: "Escolha quais vendas descontar." };

  const { error } = await supabase.rpc(
    "configurar_sincronizacao",
    opcao === "vendas" ? { p_vendas: ligar } : { p_pausa: ligar },
  );
  if (error) return { erro: "Não foi possível salvar. Tente de novo." };

  revalidatePath("/canais");
  return { ok: ligar ? "Ligada." : "Desligada." };
}

/** Liga a baixa e grava o corte na mesma transação. */
export async function ligarBaixaVendas(desdeAgora: boolean): Promise<EstadoCanal> {
  const { supabase } = await vendedorLogado();

  const { error } = await supabase.rpc("ligar_baixa_vendas", { p_desde_agora: desdeAgora });
  if (error) return { erro: "Não foi possível salvar. Tente de novo." };

  revalidatePath("/canais");
  return { ok: "Ligada." };
}

/** Só no Mercado Livre simulado, que não tem agendamento. */
export async function sincronizarAgora(): Promise<EstadoCanal> {
  const { user } = await vendedorLogado();
  const erro = "Não foi possível sincronizar. Tente de novo.";
  if (!modoSimulado()) return { erro };

  const vendaSimuladaEm = lerVendaSimulada((await cookies()).get(COOKIE_VENDA_SIMULADA)?.value, user.id);
  try {
    const { falhas, vendaSimulada } = await processarSincronizacao({ userId: user.id, vendaSimuladaEm });
    if (falhas > 0) return { erro };
    revalidatePath("/", "layout");
    if (vendaSimulada === "descontada") return { ok: "Sincronização concluída. A venda anterior foi encontrada e descontada." };
    if (vendaSimulada === "ja_descontada") return { ok: "Sincronização concluída. A venda anterior já tinha sido descontada." };
    if (vendaSimulada === "ignorada") return { ok: "Sincronização concluída. A venda anterior foi encontrada e ignorada." };
    if (vendaSimulada === "ausente") return { ok: "Sincronização concluída. A venda anterior não foi encontrada." };
    return { ok: "Sincronização concluída." };
  } catch {
    return { erro };
  }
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

/** Só no modo simulado: guarda uma venda de agora para a conferência achar depois de ligar. */
export async function simularVendaAnterior(): Promise<EstadoCanal> {
  const { user } = await vendedorLogado();
  if (!modoSimulado()) return { erro: "Não foi possível simular a venda. Tente de novo." };

  (await cookies()).set(COOKIE_VENDA_SIMULADA, `${user.id}.${Date.now()}`, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
  });
  revalidatePath("/canais");
  return { ok: "Venda anterior simulada. Ligue a baixa e toque em Sincronizar agora." };
}

export async function configurarAlertasPausa(_: EstadoCanal, dados: FormData): Promise<EstadoCanal> {
  const { supabase } = await vendedorLogado();
  const ligar = dados.has("alertas_pausa_email");
  const { error } = await supabase.rpc("configurar_alertas_pausa", { p_ligar: ligar });
  if (error) return { erro: "Não foi possível salvar a preferência. Tente de novo." };
  revalidatePath("/canais");
  return { ok: "Preferência salva." };
}
