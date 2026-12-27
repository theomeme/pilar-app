"use client";

import { Eye, EyeOff } from "lucide-react";
import Image from "next/image";
import { useState, type CSSProperties } from "react";
import { reais } from "@/lib/dinheiro";
import { textoPecasEmEstoque, textoPecasPausadas, textoPecasSemPreco } from "@/lib/estoque";

type Estoque = {
  valor: number;
  quantidade: number;
  comPreco: number;
  semPreco: number;
  pausadas: number;
};

/** `estoque` null: a consulta falhou, e o cartão avisa em vez de mostrar zeros. */
export function ResumoEstoque({ estoque }: { estoque: Estoque | null }) {
  const [visivel, setVisivel] = useState(true);
  const Icone = visivel ? Eye : EyeOff;
  const valor = estoque && visivel ? reais(estoque.valor) : "R$ ••••••";

  return (
    <section aria-labelledby="resumo-estoque-titulo" className="relative isolate flex min-h-[188px] flex-col justify-between overflow-hidden rounded-2xl bg-painel px-[18px] pt-4 pb-3.5 text-white md:min-h-[252px] md:px-8 md:py-6">
      <div className="pointer-events-none absolute top-[15px] right-2.5 -z-10 w-[39%] max-w-36 md:top-[24px] md:right-8 md:w-[37%] md:max-w-[310px]">
        <Image src="/figma/armazem.svg" width={554} height={393} priority unoptimized alt="" className="h-auto max-w-full" />
      </div>
      <div className="@container relative w-[72%] md:w-[65%]">
        <div className="flex min-h-8 items-center gap-2 text-[#d7e7f8]">
          <h2 id="resumo-estoque-titulo" className="text-sm font-semibold">Valor do estoque</h2>
          {estoque && (
            <button
              type="button"
              onClick={() => setVisivel(!visivel)}
              aria-label={visivel ? "Ocultar valor do estoque" : "Mostrar valor do estoque"}
              className="grid size-8 place-items-center rounded-full hover:bg-white/10 focus-visible:outline-white"
            >
              <Icone size={17} aria-hidden="true" />
            </button>
          )}
        </div>
        {estoque ? (
          <>
            {/* --cabe: a maior letra com que o valor termina antes da ilustração, que deixa livres
                85% da coluna. Cada caractere ocupa até 0,515 em, e 85 / 0,515 = 165. */}
            <p
              className="mt-1 text-[min(clamp(1.35rem,7.1vw,1.75rem),var(--cabe))] leading-tight font-bold tabular-nums md:text-[min(46px,var(--cabe))]"
              style={{ "--cabe": `${165 / valor.length}cqi` } as CSSProperties}
            >
              {valor}
            </p>
            <p className="mt-0.5 max-w-[85%] text-xs text-[#d7e7f8] md:text-sm">Só peças com anúncio ativo</p>
            {estoque.pausadas > 0 && (
              <p className="mt-0.5 max-w-[85%] text-xs text-[#d7e7f8]">{textoPecasPausadas(estoque.pausadas)}</p>
            )}
          </>
        ) : (
          <p role="alert" className="mt-1 max-w-[85%] text-sm font-semibold md:text-base">
            Não foi possível calcular o valor. Tente novamente.
          </p>
        )}
      </div>
      <dl className="relative mt-3 grid grid-cols-3 divide-x divide-white/20 border-t border-white/15 pt-2.5 md:mt-4 md:w-[54%] md:pt-3">
        <div className="min-w-0">
          <dt className="sr-only">{estoque ? textoPecasEmEstoque(estoque.quantidade) : "Em estoque"}</dt>
          <dd aria-hidden="true" className="text-xl leading-tight font-bold md:text-2xl">{estoque?.quantidade ?? "–"}</dd>
          <dd aria-hidden="true" className="text-xs text-[#d7e7f8] md:text-sm">Em estoque</dd>
        </div>
        <div className="min-w-0 pl-3.5 md:pl-6">
          <dt className="sr-only">Com preço</dt>
          <dd className="text-xl leading-tight font-bold md:text-2xl">{estoque?.comPreco ?? "–"}</dd>
          <dd aria-hidden="true" className="text-xs text-[#d7e7f8] md:text-sm">Com preço</dd>
        </div>
        <div className="min-w-0 pl-3.5 md:pl-6">
          <dt className="sr-only">Sem preço</dt>
          <dd className="text-xl leading-tight font-bold md:text-2xl">{estoque?.semPreco ?? "–"}</dd>
          <dd aria-hidden="true" className="text-xs text-[#d7e7f8] md:text-sm">Sem preço</dd>
          {estoque && estoque.semPreco > 0 && <dd className="sr-only">{textoPecasSemPreco(estoque.semPreco)}</dd>}
        </div>
      </dl>
    </section>
  );
}
