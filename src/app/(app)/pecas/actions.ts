"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { buscarSituacoesDePausa } from "@/lib/pausas";
import { sincronizacaoLiberada } from "@/lib/sincronizacao/opcoes";
import { paraCentavos } from "@/lib/dinheiro";
import { lerAnuncioEnjoei } from "@/lib/enjoei";

export type Estado = { erro?: string; ok?: string } | undefined;

/** Lê o formulário no formato que a função SQL `salvar_peca` recebe. */
function lerPeca(formData: FormData) {
  const titulo = String(formData.get("titulo") ?? "").trim();
  const sku = String(formData.get("sku") ?? "").trim() || null;
  const quantidade = Number(formData.get("quantidade") ?? 1);
  const custo = paraCentavos(String(formData.get("custo") ?? ""));

  if (!titulo) return { erro: "Dê um título para a peça." } as const;
  if (!Number.isInteger(quantidade) || quantidade < 0)
    return { erro: "A quantidade precisa ser um número inteiro, 0 ou mais." } as const;
  if (custo === null) return { erro: "Custo inválido. Use por exemplo 35,90." } as const;
  const enjoei = lerAnuncioEnjoei(formData);
  if ("erro" in enjoei) return enjoei;

  return {
    dados: {
      p_titulo: titulo,
      p_sku: sku,
      p_quantidade: quantidade,
      p_custo_centavos: custo,
      p_enjoei_url: enjoei.url,
      p_enjoei_preco_centavos: enjoei.precoCentavos,
    },
  } as const;
}

export async function criarPeca(_: Estado, formData: FormData): Promise<Estado> {
  const lido = lerPeca(formData);
  if ("erro" in lido) return { erro: lido.erro };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase.rpc("salvar_peca", { p_id: null, p_versao: null, ...lido.dados });
  if (error) return { erro: "Não foi possível salvar a peça." };

  revalidatePath("/pecas");
  revalidatePath("/painel");
  revalidatePath("/canais");
  redirect("/pecas");
}

/** `versao` é o `atualizado_em` da peça que a página mostrou: toda venda e toda edição mudam esse valor. */
export async function atualizarPeca(id: string, versao: string, _: Estado, formData: FormData): Promise<Estado> {
  const lido = lerPeca(formData);
  if ("erro" in lido) return { erro: lido.erro };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase.rpc("salvar_peca", { p_id: id, p_versao: versao, ...lido.dados });
  if (error?.message.includes("peca_mudou")) {
    revalidatePath(`/pecas/${id}`);
    return { erro: "Esta peça mudou depois que você abriu a página. Veja os dados atuais e refaça sua alteração." };
  }
  if (error) return { erro: "Não foi possível salvar as alterações." };

  revalidatePath("/pecas");
  revalidatePath("/painel");
  revalidatePath("/canais");
  revalidatePath(`/pecas/${id}`);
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
  if (restante === 0) {
    const pausas = sincronizacaoLiberada("pausa") ? await buscarSituacoesDePausa(supabase, id) : null;
    const mensagem = pausas?.some(({ automatica }) => automatica)
      ? " A pausa no Mercado Livre será processada em seguida."
      : "";
    return { ok: `Venda registrada. Estoque zerado.${mensagem}` };
  }
  return { ok: `Venda registrada. Restam ${restante}.` };
}
