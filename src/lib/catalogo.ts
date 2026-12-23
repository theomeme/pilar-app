import type { createClient } from "@/lib/supabase/server";
import { type FiltrosPecas, type StatusCatalogo } from "./filtros-pecas";
import { CAMPOS_PECA, type PecaCatalogo } from "./pecas";

type Cliente = Awaited<ReturnType<typeof createClient>>;
type Criterios = Pick<FiltrosPecas, "busca" | "canal" | "status">;

function consultaPecas(supabase: Cliente, campos: string, criterios: Criterios, contar = false) {
  const selecao = [
    campos,
    criterios.canal && "filtro_canal:anuncios()",
    criterios.status === "sem-preco" && "filtro_preco:anuncios()",
  ].filter(Boolean).join(",");
  const consulta = supabase.from("produtos").select(selecao, { count: "exact", head: contar });

  if (criterios.busca) {
    // Escapa o padrão de LIKE e o valor citado na expressão lógica do PostgREST.
    const termo = criterios.busca
      .replace(/[\\%_*]/g, "\\$&")
      .replace(/[\\"]/g, "\\$&");
    consulta.or(`titulo.ilike."%${termo}%",sku.ilike."%${termo}%"`);
  }
  if (criterios.canal) {
    consulta.eq("filtro_canal.canal", criterios.canal).not("filtro_canal", "is", null);
  }
  if (criterios.status === "em-estoque") consulta.gt("quantidade", 0);
  if (criterios.status === "sem-estoque") consulta.eq("quantidade", 0);
  if (criterios.status === "sem-preco") {
    consulta.not("filtro_preco.preco_centavos", "is", null).is("filtro_preco", null);
  }
  return consulta;
}

export async function listarPecas(supabase: Cliente, filtros: FiltrosPecas) {
  const inicio = (filtros.pagina - 1) * filtros.tamanho;
  const consulta = consultaPecas(supabase, CAMPOS_PECA, filtros);
  if (filtros.ordem === "titulo") consulta.order("titulo", { ascending: true });
  else consulta.order("criado_em", { ascending: false });

  return consulta.order("id").range(inicio, inicio + filtros.tamanho - 1)
    .overrideTypes<PecaCatalogo[], { merge: false }>();
}

export function contarPecas(supabase: Cliente, filtros: Criterios, status: StatusCatalogo) {
  return consultaPecas(supabase, "id", { ...filtros, status }, true);
}
