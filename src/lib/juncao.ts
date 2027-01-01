import type { createClient } from "@/lib/supabase/server";
import { listarPecas } from "./catalogo";
import { CAMPOS_PECA, type PecaCatalogo } from "./pecas";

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
// O PostgREST devolve no máximo 1.000 linhas por consulta.
const LINHAS_POR_CONSULTA = 1000;

type Titulo = { id: string; titulo: string };

/** O título de todas as peças do vendedor, ou null se alguma parte não carregar. */
async function listarTitulos(supabase: Cliente): Promise<Titulo[] | null> {
  const buscar = (inicio: number, contar = false) => supabase
    .from("produtos")
    .select("id, titulo", contar ? { count: "exact" } : undefined)
    .order("id")
    .range(inicio, inicio + LINHAS_POR_CONSULTA - 1);

  const primeira = await buscar(0, true);
  const inicios: number[] = [];
  for (let inicio = LINHAS_POR_CONSULTA; inicio < (primeira.count ?? 0); inicio += LINHAS_POR_CONSULTA) inicios.push(inicio);

  const titulos: Titulo[] = [];
  for (const { data, error } of [primeira, ...await Promise.all(inicios.map((inicio) => buscar(inicio)))]) {
    if (error || !data) return null;
    titulos.push(...data);
  }
  return titulos;
}

/** As peças de título mais parecido, comparando com o catálogo inteiro. */
async function sugestoes(supabase: Cliente, peca: Titulo): Promise<PecaCatalogo[] | null> {
  const titulos = await listarTitulos(supabase);
  if (!titulos) return null;

  const parecidas = maisParecidas(
    titulos.filter(({ id, titulo }) => id !== peca.id && semelhanca(titulo, peca.titulo) > PARECIDA),
    peca.titulo,
  ).slice(0, SUGESTOES);
  if (!parecidas.length) return [];

  const { data, error } = await supabase
    .from("produtos")
    .select(CAMPOS_PECA)
    .in("id", parecidas.map(({ id }) => id))
    .overrideTypes<PecaCatalogo[], { merge: false }>();
  if (error || !data) return null;
  return maisParecidas(data, peca.titulo);
}

/** Peças que podem ser a mesma: as de título parecido ou, com busca, as encontradas por título ou SKU. */
export async function candidatas(
  supabase: Cliente,
  peca: Titulo,
  busca: string,
): Promise<{ pecas: PecaCatalogo[]; temMais: boolean } | null> {
  if (!busca) {
    const pecas = await sugestoes(supabase, peca);
    return pecas && { pecas, temMais: false };
  }

  const { data, count, error } = await listarPecas(supabase, {
    busca,
    canal: "",
    status: "todas",
    ordem: "recentes",
    pagina: 1,
    tamanho: RESULTADOS + 1,
  });
  if (error || !data) return null;

  const outras = maisParecidas(data.filter(({ id }) => id !== peca.id), peca.titulo);
  return { pecas: outras.slice(0, RESULTADOS), temMais: (count ?? 0) > data.length || outras.length > RESULTADOS };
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
