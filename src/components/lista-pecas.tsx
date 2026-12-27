import { Box, ChevronRight, Ellipsis } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { nomeCanal, porCanal } from "@/lib/anuncio";
import { reais } from "@/lib/dinheiro";
import { fotoDaPeca, precoDaPeca, unidades, type PecaCatalogo } from "@/lib/pecas";
import { selo } from "./estilos";
import { IdentidadeCanal } from "./identidade-canal";

/** A foto cobre o ícone. Se ela saiu do ar no Mercado Livre, o ícone aparece. */
export function MiniaturaPeca({ foto, className = "" }: { foto: string | null; className?: string }) {
  return (
    <span className={`relative grid size-11 shrink-0 place-items-center overflow-hidden rounded-lg bg-nevoa text-destaque md:size-12 ${className}`} aria-hidden="true">
      <Box size={23} strokeWidth={1.5} />
      {foto && <Image src={foto} alt="" fill unoptimized className="object-cover" />}
    </span>
  );
}

export function SeloEstoque({ quantidade }: { quantidade: number }) {
  return quantidade > 0
    ? <span className={selo.sucesso}>Em estoque</span>
    : <span className={selo.neutro}>Sem estoque</span>;
}

function PrecoDaPeca({ preco }: { preco: number | null }) {
  return preco === null
    ? <span className="text-aviso">Sem preço</span>
    : <strong className="font-bold">{reais(preco)}</strong>;
}

function CanaisDaPeca({ anuncios }: { anuncios: PecaCatalogo["anuncios"] }) {
  const canais = [...new Set([...anuncios].sort(porCanal).map(({ canal }) => canal))];
  if (!canais.length) return <span className="text-suave">Sem anúncio</span>;

  return (
    <span className="flex items-center gap-2">
      {canais.map((canal) => <IdentidadeCanal key={canal} canal={canal} tamanho={24} />)}
      <span className="text-suave">
        {canais.length === 1 ? nomeCanal(canais[0]) : `${canais.length} canais`}
      </span>
    </span>
  );
}

function AcoesDaPeca({ peca }: { peca: PecaCatalogo }) {
  return (
    <details className="relative shrink-0">
      <summary aria-label={`Ações de ${peca.titulo}`} className="grid size-8 place-items-center rounded-lg text-suave hover:bg-nevoa">
        <Ellipsis size={19} aria-hidden="true" />
      </summary>
      <div className="absolute top-full right-0 z-10 w-max rounded-lg border border-borda bg-superficie p-1 shadow-sm">
        <Link href={`/pecas/${peca.id}`} className="block rounded-md px-3 py-2 text-sm font-semibold text-destaque hover:bg-nevoa">
          Abrir ficha
        </Link>
      </div>
    </details>
  );
}

export function ListaPecas({ pecas, recentes = false }: { pecas: PecaCatalogo[]; recentes?: boolean }) {
  return (
    <>
      <table className="hidden w-full text-left text-sm md:table">
        <thead className="border-y border-borda bg-fundo text-[13px]">
          <tr>
            <th scope="col" className="w-[27%] py-3 pr-2 pl-6 font-semibold">Peça</th>
            <th scope="col" className="w-[18%] px-2 py-3 font-semibold">Canais</th>
            <th scope="col" className="w-[10%] px-2 py-3 font-semibold">Estoque</th>
            <th scope="col" className="w-[12%] px-2 py-3 font-semibold">Custo unitário</th>
            <th scope="col" className="w-[13%] px-2 py-3 font-semibold">Preço de venda</th>
            <th scope="col" className="px-2 py-3 font-semibold">Status</th>
            <th scope="col" className="w-12"><span className="sr-only">Ações</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-borda">
          {pecas.map((peca) => (
            <tr key={peca.id} className="hover:bg-fundo">
              <td className={`pr-2 pl-6 ${recentes ? "py-[13px]" : "py-2.5"}`}>
                <Link href={`/pecas/${peca.id}`} className="flex items-center gap-3 hover:text-destaque">
                  <MiniaturaPeca foto={fotoDaPeca(peca.anuncios)} />
                  <span className="min-w-0">
                    <strong className="block font-bold">{peca.titulo}</strong>
                    {peca.sku && <span className="block text-xs text-suave">{peca.sku}</span>}
                  </span>
                </Link>
              </td>
              <td className="px-2"><CanaisDaPeca anuncios={peca.anuncios} /></td>
              <td className="px-2 text-suave">{unidades(peca.quantidade)}</td>
              <td className="px-2 text-suave">{reais(peca.custo_centavos)}</td>
              <td className="px-2"><PrecoDaPeca preco={precoDaPeca(peca.anuncios)} /></td>
              <td className="px-2"><SeloEstoque quantidade={peca.quantidade} /></td>
              <td className="pr-6"><AcoesDaPeca peca={peca} /></td>
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="divide-y divide-borda px-3 md:hidden">
        {(recentes ? pecas.slice(0, 4) : pecas).map((peca) => {
          const preco = precoDaPeca(peca.anuncios);
          return (
            <li key={peca.id} className={recentes ? "" : "relative min-h-[87px] py-3"}>
              {recentes ? (
                <Link href={`/pecas/${peca.id}`} className="flex min-h-[65px] items-center gap-3 py-2 hover:text-destaque">
                  <MiniaturaPeca foto={fotoDaPeca(peca.anuncios)} className="size-[46px]" />
                  <span className="min-w-0 flex-1">
                    <strong className="block truncate text-sm">{peca.titulo}</strong>
                    <span className="mt-0.5 block text-xs text-suave">
                      {peca.quantidade ? unidades(peca.quantidade) : "Sem estoque"} · {preco === null ? "Sem preço" : reais(preco)}
                    </span>
                  </span>
                  <ChevronRight size={17} className="mr-1 shrink-0 text-suave" aria-hidden="true" />
                </Link>
              ) : (
                <>
                  <Link href={`/pecas/${peca.id}`} className="flex items-start gap-3 pr-8 hover:text-destaque">
                    <MiniaturaPeca foto={fotoDaPeca(peca.anuncios)} className="size-[46px]" />
                    <span className="min-w-0">
                      <strong className="block truncate text-sm">{peca.titulo}</strong>
                      {peca.sku && <span className="mt-0.5 block truncate text-xs text-suave">{peca.sku}</span>}
                    </span>
                  </Link>
                  <div className="-mt-2.5 ml-[58px] flex min-h-7 flex-wrap items-center justify-between gap-x-2 text-sm">
                    <PrecoDaPeca preco={preco} />
                    <SeloEstoque quantidade={peca.quantidade} />
                  </div>
                  <div className="absolute top-1 right-0"><AcoesDaPeca peca={peca} /></div>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
