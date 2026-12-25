"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Estado } from "../../actions";

const ERROS: Record<string, string> = {
  confirmar_estoque: "Uma das peças já teve venda. Informe quantas unidades você ainda tem.",
  confirmar_enjoei: "As duas peças têm link do Enjoei. Confirme que o outro anúncio saiu do ar.",
  peca_nao_encontrada: "Uma das peças não está mais no catálogo.",
};

export async function juntarPecas(saiId: string, ficaId: string, _: Estado, formData: FormData): Promise<Estado> {
  const campoEstoque = formData.get("estoque");
  const texto = campoEstoque === null ? null : String(campoEstoque).trim();
  const estoque = texto === null ? null : Number(texto);
  if (texto === "" || (estoque !== null && (!Number.isInteger(estoque) || estoque < 0)))
    return { erro: "Informe quantas unidades você ainda tem: 0 ou mais." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase.rpc("juntar_pecas", {
    p_sai_id: saiId,
    p_fica_id: ficaId,
    p_estoque: estoque,
    p_enjoei_encerrado: formData.get("enjoei-encerrado") === "sim",
  });

  // Também no erro: se uma venda entrou no meio, a tela volta com a pergunta que faltava.
  revalidatePath(`/pecas/${saiId}/juntar`);
  if (error) {
    const codigo = Object.keys(ERROS).find((chave) => error.message.includes(chave));
    return { erro: codigo ? ERROS[codigo] : "Não foi possível juntar as peças. Tente de novo." };
  }

  revalidatePath("/pecas");
  revalidatePath("/painel");
  revalidatePath("/canais");
  revalidatePath(`/pecas/${ficaId}`);
  redirect(`/pecas/${ficaId}?juntada=1`);
}
