"use client";

import { ChevronDown, Search, SlidersHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import type { ComponentProps, FormEvent } from "react";
import { CANAIS, nomeCanal } from "@/lib/anuncio";
import { lerFiltros, STATUS_CATALOGO, TAMANHOS, urlPecas, type FiltrosPecas } from "@/lib/filtros-pecas";
import { botao, botaoSecundario, campo } from "./estilos";

/**
 * O Safari ignora a altura mínima e o espaço interno do seletor nativo, que saía com metade
 * da altura dos outros campos. Sem a aparência do sistema, ele segue as classes, e a seta é nossa.
 */
function Seletor({ moldura = "", className, ...atributos }: ComponentProps<"select"> & { moldura?: string }) {
  return (
    <span className={`relative block min-w-0 ${moldura}`}>
      <select {...atributos} className={`w-full appearance-none ${className}`} />
      <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2" aria-hidden="true" />
    </span>
  );
}

export function FiltrosCatalogo({ filtros }: { filtros: FiltrosPecas }) {
  const router = useRouter();

  function aplicar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formData = new FormData(evento.currentTarget);
    const novos = lerFiltros({
      ...Object.fromEntries(formData.entries()) as Record<string, string>,
      ordem: String(formData.get("ordem") || filtros.ordem),
      canal: String(formData.get("canal") || formData.get("canal-mobile") || ""),
      tamanho: String(filtros.tamanho),
    });
    router.push(urlPecas(novos));
  }

  return (
    <form onSubmit={aplicar} role="search" aria-label="Buscar e filtrar peças" className="flex items-start gap-2.5 md:items-center md:gap-4 md:border-b md:border-borda md:px-6 md:py-4">
      <label className="relative block min-w-0 flex-1 md:max-w-[464px]">
        <Search className="pointer-events-none absolute top-1/2 left-4 size-[19px] -translate-y-1/2 text-suave" aria-hidden="true" />
        <input
          name="busca"
          type="search"
          aria-label="Buscar por título ou SKU"
          placeholder="Buscar por título ou SKU"
          defaultValue={filtros.busca}
          maxLength={160}
          className={`${campo} h-12 w-full pl-11 md:h-11`}
        />
      </label>
      <Seletor
        name="canal"
        aria-label="Canal de venda"
        defaultValue={filtros.canal}
        onChange={(evento) => {
          const mobile = evento.currentTarget.form?.elements.namedItem("canal-mobile");
          if (mobile instanceof HTMLSelectElement) mobile.value = evento.currentTarget.value;
          evento.currentTarget.form?.requestSubmit();
        }}
        moldura="ml-auto hidden min-w-50 md:block"
        className={`${campo} pr-10`}
      >
        <option value="">Todos os canais</option>
        {CANAIS.map((canal) => <option value={canal} key={canal}>{nomeCanal(canal)}</option>)}
      </Seletor>
      <details className="relative">
        <summary className={`${botaoSecundario} size-12 px-0 md:h-11 md:w-auto md:px-4`} aria-label="Filtros">
          <SlidersHorizontal className="size-5 shrink-0" aria-hidden="true" />
          <span className="hidden md:inline">Filtros</span>
        </summary>
        <div className="absolute top-full right-0 z-10 mt-2 grid w-[min(290px,calc(100vw-32px))] gap-3 rounded-xl border border-borda bg-superficie p-4 shadow-lg">
          <label className="grid gap-1 text-sm font-semibold">
            Status
            <Seletor name="status" defaultValue={filtros.status} className={`${campo} pr-10`}>
              {STATUS_CATALOGO.map(({ valor, rotulo }) => <option value={valor} key={valor}>{rotulo}</option>)}
            </Seletor>
          </label>
          <label className="grid gap-1 text-sm font-semibold md:hidden">
            Canal
            <Seletor
              name="canal-mobile"
              defaultValue={filtros.canal}
              className={`${campo} pr-10`}
              onChange={(evento) => {
                const desktop = evento.currentTarget.form?.elements.namedItem("canal");
                if (desktop instanceof HTMLSelectElement) desktop.value = evento.currentTarget.value;
              }}
            >
              <option value="">Todos os canais</option>
              {CANAIS.map((canal) => <option value={canal} key={canal}>{nomeCanal(canal)}</option>)}
            </Seletor>
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            Ordenar por
            <Seletor name="ordem" defaultValue={filtros.ordem} className={`${campo} pr-10`}>
              <option value="recentes">Mais recentes</option>
              <option value="titulo">Título de A a Z</option>
            </Seletor>
          </label>
          <button type="submit" className={botao}>Aplicar filtros</button>
        </div>
      </details>
      <button type="submit" className="sr-only focus:not-sr-only">Buscar</button>
    </form>
  );
}

export function OrdenarPecas({ filtros }: { filtros: FiltrosPecas }) {
  const router = useRouter();
  return (
    <Seletor
      aria-label="Ordenar peças"
      value={filtros.ordem}
      onChange={(evento) => router.push(urlPecas({ ...filtros, ordem: evento.target.value === "titulo" ? "titulo" : "recentes", pagina: 1 }))}
      moldura="max-w-[60%] text-destaque"
      className="min-h-11 pr-9 text-sm font-bold pointer-coarse:text-base"
    >
      <option value="recentes">Mais recentes</option>
      <option value="titulo">Título de A a Z</option>
    </Seletor>
  );
}

export function TamanhoPagina({ filtros }: { filtros: FiltrosPecas }) {
  const router = useRouter();
  return (
    <label className="hidden items-center gap-3 whitespace-nowrap md:flex">
      Itens por página
      <Seletor
        aria-label="Itens por página"
        value={filtros.tamanho}
        onChange={(evento) => router.push(urlPecas({ ...filtros, tamanho: Number(evento.target.value), pagina: 1 }))}
        moldura="text-tinta"
        className="min-h-9 pr-9 pl-2 font-bold"
      >
        {TAMANHOS.map((tamanho) => <option key={tamanho}>{tamanho}</option>)}
      </Seletor>
    </label>
  );
}
