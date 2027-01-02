import type { createClient } from "@/lib/supabase/server";
import { textoImportacao } from "@/lib/estoque";
import { buscarAnunciosDoVendedor, type AnuncioMl } from "./anuncios";
import { obterTokenValido } from "./conta";

type Cliente = Awaited<ReturnType<typeof createClient>>;

export type ResultadoImportacao =
  | { ok: true; mensagem: string; entraram: number; atualizados: number }
  | { ok: false; erro: string };

export const ERRO_IMPORTACAO = "Não foi possível importar os anúncios. Tente de novo.";
export const ERRO_SEM_ANUNCIOS =
  "Esta conta não tem anúncio ativo ou pausado no Mercado Livre. Confira se é a conta certa.";
export const ERRO_SEM_CONTA = "Conecte o Mercado Livre para importar os anúncios.";
export const ERRO_RECONECTAR = "Conecte o Mercado Livre de novo.";

const GRAVACOES_POR_VEZ = 10;

const segundos = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

type Gravacao = "criado" | "atualizado" | "ignorado" | "falhou";

async function gravarAnuncio(
  supabase: Cliente,
  contaId: string,
  lojaId: string,
  anuncio: AnuncioMl,
  codigosDeErro: Set<string>,
): Promise<Gravacao> {
  const { data, error } = await supabase.rpc("importar_anuncio_mercado_livre", {
    p_conta_id: contaId,
    p_id_externo: anuncio.id,
    p_url: anuncio.url,
    p_titulo: anuncio.titulo,
    p_preco_centavos: anuncio.precoCentavos,
    p_quantidade: anuncio.quantidade,
    p_status: anuncio.status,
    p_foto_url: anuncio.fotoUrl,
    p_status_bruto: anuncio.vendedorId === lojaId ? anuncio.statusBruto : null,
    p_observado_em: anuncio.observadoEm,
    p_loja_id: lojaId,
  });
  if (error) {
    codigosDeErro.add(error.code || "sem código");
    return "falhou";
  }
  if (data === "criado" || data === "atualizado" || data === "ignorado") return data;
  return "falhou";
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

  const inicioBusca = Date.now();
  let busca: Awaited<ReturnType<typeof buscarAnunciosDoVendedor>>;
  try {
    // Busca tudo antes de gravar: se a API falhar, o estoque existente permanece.
    busca = await buscarAnunciosDoVendedor(token.idExterno, token.accessToken);
  } catch {
    return { ok: false, erro: ERRO_IMPORTACAO };
  }

  const inicioGravacao = Date.now();
  const { encontrados, anuncios } = busca;
  const total: Record<Gravacao, number> = { criado: 0, atualizado: 0, ignorado: 0, falhou: 0 };
  const codigosDeErro = new Set<string>();
  for (let i = 0; i < anuncios.length; i += GRAVACOES_POR_VEZ) {
    const gravacoes = await Promise.all(
      anuncios
        .slice(i, i + GRAVACOES_POR_VEZ)
        .map((anuncio) => gravarAnuncio(supabase, token.contaId, token.idExterno, anuncio, codigosDeErro)),
    );
    for (const gravacao of gravacoes) total[gravacao] += 1;
  }

  // Sem isto, só dá para saber o tempo e se faltou anúncio importando com o cronômetro na mão.
  console.info(
    `Importação do Mercado Livre: ${busca.total} anúncios na conta, ${encontrados} encontrados, ${total.criado} novos, ${total.atualizado} atualizados, ${total.ignorado} encerrados. ` +
      `Busca em ${segundos(inicioGravacao - inicioBusca)}, gravação em ${segundos(Date.now() - inicioGravacao)}.`,
  );

  const semDados = encontrados - anuncios.length;
  const deFora = semDados + total.falhou;
  if (deFora > 0) {
    const codigos = [...codigosDeErro].join(", ") || "nenhum";
    console.error(
      `Importação do Mercado Livre: ${deFora} de ${encontrados} anúncios de fora (sem dados: ${semDados}, falha ao gravar: ${total.falhou}, códigos do banco: ${codigos}).`,
    );
  }

  if (total.criado + total.atualizado === 0) {
    return { ok: false, erro: deFora > 0 ? ERRO_IMPORTACAO : ERRO_SEM_ANUNCIOS };
  }

  return {
    ok: true,
    mensagem: textoImportacao(total.criado, total.atualizado, deFora),
    entraram: total.criado,
    atualizados: total.atualizado,
  };
}
