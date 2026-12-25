"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { paraCentavos } from "@/lib/dinheiro";
import { lerLinkEnjoei } from "@/lib/enjoei";

export type Estado = { erro?: string; ok?: string } | undefined;

function lerPeca(formData: FormData) {
  const titulo = String(formData.get("titulo") ?? "").trim();
  const sku = String(formData.get("sku") ?? "").trim() || null;
  const quantidade = Number(formData.get("quantidade") ?? 1);
  const custo = paraCentavos(String(formData.get("custo") ?? ""));

  if (!titulo) return { erro: "Dê um título para a peça." } as const;
  if (!Number.isInteger(quantidade) || quantidade < 0)
    return { erro: "A quantidade precisa ser um número inteiro, 0 ou mais." } as const;
  if (custo === null) return { erro: "Custo inválido. Use por exemplo 35,90." } as const;

  return { dados: { titulo, sku, quantidade, custo_centavos: custo } } as const;
}

/**
 * Devolve o erro do banco, ou null se deu certo. Procura pela peça, e não pelo id de um anúncio,
 * porque ela pode ter mais de um do Enjoei: nada no banco impede. Nesse caso, todos mudam juntos.
 */
async function salvarEnjoei(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  produtoId: string,
  url: string | null,
) {
  if (!url) {
    const { error } = await supabase
      .from("anuncios")
      .delete()
      .eq("produto_id", produtoId)
      .eq("canal", "enjoei")
      .eq("user_id", userId);
    return error;
  }

  const { data: atualizados, error } = await supabase
    .from("anuncios")
    .update({ url, atualizado_em: new Date().toISOString() })
    .eq("produto_id", produtoId)
    .eq("canal", "enjoei")
    .eq("user_id", userId)
    .select("id");
  if (error) return error;
  if (atualizados.length) return null;

  const { error: erroAoCriar } = await supabase
    .from("anuncios")
    .insert({ user_id: userId, produto_id: produtoId, canal: "enjoei", url });
  return erroAoCriar;
}

export async function criarPeca(_: Estado, formData: FormData): Promise<Estado> {
  const lido = lerPeca(formData);
  if ("erro" in lido) return { erro: lido.erro };
  const enjoei = lerLinkEnjoei(formData);
  if (enjoei && typeof enjoei === "object") return enjoei;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data, error } = await supabase
    .from("produtos")
    .insert({ ...lido.dados, user_id: user.id })
    .select("id")
    .single();
  if (error || !data) return { erro: "Não foi possível salvar a peça." };

  if (enjoei && (await salvarEnjoei(supabase, user.id, data.id, enjoei)))
    return { erro: "A peça foi salva, mas o link do Enjoei não." };

  revalidatePath("/pecas");
  revalidatePath("/painel");
  revalidatePath("/canais");
  redirect("/pecas");
}

/** `versao` é o `atualizado_em` da peça que a página mostrou: toda venda e toda edição mudam esse valor. */
export async function atualizarPeca(id: string, versao: string, _: Estado, formData: FormData): Promise<Estado> {
  const lido = lerPeca(formData);
  if ("erro" in lido) return { erro: lido.erro };
  const enjoei = lerLinkEnjoei(formData);
  if (enjoei && typeof enjoei === "object") return enjoei;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: salvas, error } = await supabase
    .from("produtos")
    .update({ ...lido.dados, atualizado_em: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("atualizado_em", versao)
    .select("id");
  if (error) return { erro: "Não foi possível salvar as alterações." };
  if (!salvas.length) {
    revalidatePath(`/pecas/${id}`);
    return { erro: "Esta peça mudou depois que você abriu a página. Veja os dados atuais e refaça sua alteração." };
  }

  const erroEnjoei = await salvarEnjoei(supabase, user.id, id, enjoei);
  revalidatePath("/pecas");
  revalidatePath("/painel");
  revalidatePath("/canais");
  revalidatePath(`/pecas/${id}`);
  if (erroEnjoei) return { erro: "As alterações foram salvas, mas o link do Enjoei não." };
  return { ok: "Alterações salvas." };
}

export async function excluirPeca(id: string): Promise<Estado> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase.from("produtos").delete().eq("id", id).eq("user_id", user.id);
  if (error) return { erro: "Não foi possível excluir a peça." };

  revalidatePath("/pecas");
  revalidatePath("/painel");
  revalidatePath("/canais");
  redirect("/pecas");
}

export async function venderNoEnjoei(id: string, _: Estado, formData: FormData): Promise<Estado> {
  const preco = paraCentavos(String(formData.get("preco") ?? ""));
  if (preco === null) return { erro: "Preço inválido. Use por exemplo 89,90." };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: restante, error } = await supabase.rpc("registrar_venda_manual", {
    p_produto_id: id,
    p_canal: "enjoei",
    p_bruto_centavos: preco,
  });
  if (error) {
    return {
      erro: error.message.includes("sem_estoque")
        ? "Esta peça já está sem estoque."
        : "Não foi possível registrar a venda.",
    };
  }

  revalidatePath("/pecas");
  revalidatePath("/painel");
  revalidatePath("/canais");
  revalidatePath(`/pecas/${id}`);
  return {
    ok:
      restante === 0
        ? "Venda registrada. Era a última unidade."
        : `Venda registrada. Restam ${restante}.`,
  };
}
