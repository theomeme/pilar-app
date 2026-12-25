import type { createClient } from "@/lib/supabase/server";
import { textoImportacao } from "@/lib/estoque";
import { buscarAnunciosDoVendedor, type AnuncioMl } from "./anuncios";
import { obterTokenValido } from "./conta";
import { ErroMercadoLivre } from "./oauth";

type Cliente = Awaited<ReturnType<typeof createClient>>;

export type ResultadoImportacao =
  | { ok: true; mensagem: string; entraram: number; atualizados: number }
  | { ok: false; erro: string };

export const ERRO_IMPORTACAO = "Não foi possível importar os anúncios. Tente de novo.";
export const ERRO_SEM_CONTA = "Conecte o Mercado Livre para importar os anúncios.";
export const ERRO_RECONECTAR = "Conecte o Mercado Livre de novo.";

async function gravarAnuncio(
  supabase: Cliente,
  contaId: string,
  anuncio: AnuncioMl,
): Promise<"criado" | "atualizado" | "ignorado"> {
  const { data, error } = await supabase.rpc("importar_anuncio_mercado_livre", {
    p_conta_id: contaId,
    p_id_externo: anuncio.id,
    p_url: anuncio.url,
    p_titulo: anuncio.titulo,
    p_preco_centavos: anuncio.precoCentavos,
    p_quantidade: anuncio.quantidade,
    p_status: anuncio.status,
  });
  if (error) throw new ErroMercadoLivre("falha");
  if (data === "criado" || data === "atualizado" || data === "ignorado") return data;
  throw new ErroMercadoLivre("falha");
}

export async function importarAnunciosMercadoLivre(
  supabase: Cliente,
  userId: string,
): Promise<ResultadoImportacao> {
  let token: Awaited<ReturnType<typeof obterTokenValido>>;
  try {
    token = await obterTokenValido(supabase, userId);
  } catch {
    return { ok: false, erro: ERRO_IMPORTACAO };
  }
  if (!token.ok) {
    return { ok: false, erro: token.motivo === "ausente" ? ERRO_SEM_CONTA : ERRO_RECONECTAR };
  }

  let anuncios: AnuncioMl[];
  try {
    // Busca tudo antes de gravar: se a API falhar, o estoque existente permanece.
    anuncios = await buscarAnunciosDoVendedor(token.idExterno, token.accessToken);
  } catch {
    return { ok: false, erro: ERRO_IMPORTACAO };
  }

  let entraram = 0;
  let atualizados = 0;
  try {
    for (const anuncio of anuncios) {
      const resultado = await gravarAnuncio(supabase, token.contaId, anuncio);
      if (resultado === "criado") entraram += 1;
      if (resultado === "atualizado") atualizados += 1;
    }
  } catch {
    return { ok: false, erro: ERRO_IMPORTACAO };
  }

  return {
    ok: true,
    mensagem: textoImportacao(entraram, atualizados),
    entraram,
    atualizados,
  };
}
