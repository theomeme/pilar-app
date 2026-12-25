import type { createClient } from "@/lib/supabase/server";
import { listarPecas } from "./catalogo";
import type { PecaCatalogo } from "./pecas";

type Cliente = Awaited<ReturnType<typeof createClient>>;

const LIGACOES = new Set(["a", "as", "com", "da", "das", "de", "do", "dos", "e", "em", "o", "os", "para", "por"]);

function palavras(titulo: string): Set<string> {
  const semAcento = titulo.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  return new Set(semAcento.split(/[^\p{L}\p{N}]+/u).filter((palavra) => palavra && !LIGACOES.has(palavra)));
}

/** De 0 (nenhuma palavra em comum) a 1 (as mesmas palavras), sem contar acento, ordem nem "de", "com"... */
export function semelhanca(a: string, b: string): number {
  const deA = palavras(a);
  const deB = palavras(b);
  const comuns = [...deA].filter((palavra) => deB.has(palavra)).length;
  if (!comuns) return 0;
  // O título do Mercado Livre costuma ser o cadastrado com mais palavras.
  const umContemOutro = comuns >= 2 && comuns === Math.min(deA.size, deB.size);
  const nota = (2 * comuns) / (deA.size + deB.size);
  return umContemOutro ? Math.max(nota, 0.6) : nota;
}

export function maisParecidas<T extends { titulo: string }>(pecas: T[], titulo: string): T[] {
  return pecas
    .map((peca) => ({ peca, nota: semelhanca(peca.titulo, titulo) }))
    .sort((a, b) => b.nota - a.nota)
    .map(({ peca }) => peca);
}

const SUGESTOES = 5;
// Acima da metade: "Jaqueta jeans" não puxa "Saia jeans".
const PARECIDA = 0.5;
const RESULTADOS = 20;
// O PostgREST devolve no máximo 1.000 linhas. Acima disso, a busca encontra o resto.
const PECAS_COMPARADAS = 1000;

/** Peças que podem ser a mesma: as de título parecido ou, com busca, as encontradas por título ou SKU. */
export async function candidatas(
  supabase: Cliente,
  peca: { id: string; titulo: string },
  busca: string,
): Promise<{ pecas: PecaCatalogo[]; temMais: boolean } | null> {
  const { data, count, error } = await listarPecas(supabase, {
    busca,
    canal: "",
    status: "todas",
    ordem: "recentes",
    pagina: 1,
    tamanho: busca ? RESULTADOS + 1 : PECAS_COMPARADAS,
  });
  if (error || !data) return null;

  const outras = maisParecidas(data.filter(({ id }) => id !== peca.id), peca.titulo);
  if (busca) return { pecas: outras.slice(0, RESULTADOS), temMais: (count ?? 0) > data.length || outras.length > RESULTADOS };
  return {
    pecas: outras.filter(({ titulo }) => semelhanca(titulo, peca.titulo) > PARECIDA).slice(0, SUGESTOES),
    temMais: false,
  };
}

export type AnuncioDaJuncao = {
  id: string;
  canal: string;
  status: string;
  url: string | null;
  id_externo: string | null;
};

export type PecaDaJuncao = {
  id: string;
  titulo: string;
  sku: string | null;
  quantidade: number;
  custo_centavos: number;
  anuncios: AnuncioDaJuncao[];
};

/**
 * Prévia do que a função SQL `juntar_pecas` vai fazer, para o vendedor conferir antes.
 * Quem garante as regras é o banco.
 */
export function preverJuncao(sai: PecaDaJuncao, fica: PecaDaJuncao, saiTeveVenda: boolean) {
  const enjoeiQueFica = fica.anuncios.find(({ canal }) => canal === "enjoei");
  const chegam = enjoeiQueFica ? sai.anuncios.filter(({ canal }) => canal !== "enjoei") : sai.anuncios;
  const enjoeiDescartado = enjoeiQueFica
    && sai.anuncios.find(({ canal, status, url }) => canal === "enjoei" && status === "ativo" && url !== enjoeiQueFica.url);

  return {
    anuncios: [...fica.anuncios, ...chegam],
    enjoeiDescartado: enjoeiDescartado ?? null,
    confirmarEstoque: fica.quantidade > 0 && (sai.quantidade === 0 || saiTeveVenda),
  };
}
