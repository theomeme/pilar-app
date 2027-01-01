import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CabecalhoCatalogo } from "@/components/cabecalho-catalogo";
import { FiltrosCatalogo, OrdenarPecas, TamanhoPagina } from "@/components/filtros-catalogo";
import { ListaPecas } from "@/components/lista-pecas";
import { contarPecas, listarPecas } from "@/lib/catalogo";
import { lerFiltros, STATUS_CATALOGO, urlPecas } from "@/lib/filtros-pecas";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Peças · Pilar" };

export default async function PecasPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filtros = lerFiltros(await searchParams);
  const supabase = await createClient();
  const [resultado, ...contagens] = await Promise.all([
    listarPecas(supabase, filtros),
    ...STATUS_CATALOGO.map(({ valor }) => contarPecas(supabase, filtros, valor)),
  ]);

  // null: a lista e a contagem falharam. Sem saber o total, a página pedida pode existir.
  const total = resultado.count ?? contagens[STATUS_CATALOGO.findIndex(({ valor }) => valor === filtros.status)]?.count;
  const ultima = Math.max(1, Math.ceil((total ?? 0) / filtros.tamanho));
  if (total !== null && filtros.pagina > ultima) redirect(urlPecas({ ...filtros, pagina: ultima }));

  const pecas = resultado.data ?? [];
  const inicio = ((filtros.pagina - 1) * filtros.tamanho) + 1;
  const paginas = [...new Set([1, filtros.pagina - 1, filtros.pagina, filtros.pagina + 1, ultima])]
    .filter((pagina) => pagina >= 1 && pagina <= ultima)
    .sort((a, b) => a - b);

  return (
    <>
      <CabecalhoCatalogo>Peças</CabecalhoCatalogo>
      <section aria-label="Catálogo" className="mt-5 flex flex-col md:mt-[26px] md:rounded-2xl md:border md:border-borda md:bg-superficie">
        <nav className="order-2 mt-4 flex flex-wrap items-center gap-2 md:order-1 md:mt-0 md:min-h-[61px] md:gap-6 md:border-b md:border-borda md:px-6" aria-label="Status do estoque">
          {STATUS_CATALOGO.map(({ valor, rotulo }, indice) => {
            const ativo = valor === filtros.status;
            const classeAtiva = ativo ? "border-transparent bg-selecao text-destaque md:border-primaria md:bg-transparent" : "border-contorno bg-superficie text-suave md:border-transparent md:bg-transparent";
            return (
              <Link
                key={valor}
                href={urlPecas({ ...filtros, status: valor, pagina: 1 })}
                className={`min-h-9 items-center gap-1.5 rounded-full border px-2.5 text-xs font-bold hover:text-destaque sm:px-3 md:min-h-[61px] md:gap-3 md:rounded-none md:border-0 md:border-b-2 md:px-0 md:text-sm ${classeAtiva} ${valor === "sem-preco" && !ativo ? "hidden md:inline-flex" : "inline-flex"}`}
                aria-current={ativo ? "page" : undefined}
              >
                {ativo && <Check className="size-3.5 md:hidden" aria-hidden="true" />}
                {rotulo}
                <span className={`hidden rounded-full px-2 py-0.5 text-xs md:inline ${ativo ? "bg-selecao" : "bg-nevoa text-suave"}`}>
                  {contagens[indice].count ?? "–"}
                </span>
              </Link>
            );
          })}
        </nav>

        <div className="order-1 md:order-2">
          <FiltrosCatalogo key={urlPecas(filtros)} filtros={filtros} />
        </div>
        <div className="order-3 mt-3 flex min-h-9 items-center justify-between pl-0.5 text-sm text-suave md:hidden">
          <span>{total ?? "–"} {total === 1 ? "peça" : "peças"}</span>
          <OrdenarPecas filtros={filtros} />
        </div>

        <div className="order-4 mt-2 rounded-2xl border border-borda bg-superficie md:mt-0 md:rounded-none md:border-0">
          {resultado.error ? (
            <p role="alert" className="p-6 text-sm text-erro">Não foi possível carregar as peças. Tente novamente.</p>
          ) : pecas.length ? (
            <ListaPecas pecas={pecas} />
          ) : (
            <p className="p-6 text-sm text-suave">
              {filtros.busca || filtros.canal || filtros.status !== "todas"
                ? "Nenhuma peça encontrada com esses filtros."
                : "Nenhuma peça cadastrada ainda."}
            </p>
          )}
        </div>

        {total !== null && total > 0 && (
          <div className="order-5 flex min-h-[71px] flex-wrap items-center justify-between gap-3 pt-2 text-xs text-suave md:border-t md:border-borda md:px-6 md:pt-0">
            <span>{pecas.length > 0 && `${inicio}–${inicio + pecas.length - 1} de `}{total} {total === 1 ? "peça" : "peças"}</span>
            <div className="flex flex-wrap items-center gap-4">
              <TamanhoPagina filtros={filtros} />
              <nav aria-label="Páginas do catálogo" className="flex items-center gap-1">
                <Link
                  href={urlPecas({ ...filtros, pagina: filtros.pagina - 1 })}
                  aria-label="Página anterior"
                  aria-disabled={filtros.pagina === 1}
                  tabIndex={filtros.pagina === 1 ? -1 : undefined}
                  className="grid size-8 place-items-center rounded-full hover:bg-nevoa aria-disabled:pointer-events-none aria-disabled:opacity-35"
                >
                  <ChevronLeft size={17} aria-hidden="true" />
                </Link>
                {paginas.map((pagina, indice) => (
                  <span key={pagina} className="flex items-center gap-1">
                    {indice > 0 && pagina - paginas[indice - 1] > 1 && <span aria-hidden="true">…</span>}
                    <Link
                      href={urlPecas({ ...filtros, pagina })}
                      aria-label={`Página ${pagina}`}
                      aria-current={pagina === filtros.pagina ? "page" : undefined}
                      className="grid size-8 place-items-center rounded-full font-semibold hover:bg-nevoa aria-[current=page]:bg-selecao aria-[current=page]:text-destaque"
                    >
                      {pagina}
                    </Link>
                  </span>
                ))}
                <Link
                  href={urlPecas({ ...filtros, pagina: filtros.pagina + 1 })}
                  aria-label="Próxima página"
                  aria-disabled={filtros.pagina >= ultima}
                  tabIndex={filtros.pagina >= ultima ? -1 : undefined}
                  className="grid size-8 place-items-center rounded-full hover:bg-nevoa aria-disabled:pointer-events-none aria-disabled:opacity-35"
                >
                  <ChevronRight size={17} aria-hidden="true" />
                </Link>
              </nav>
            </div>
          </div>
        )}
      </section>
    </>
  );
}
