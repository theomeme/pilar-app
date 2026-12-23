"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconeCanais, IconePainel, IconePecas } from "./icones";

const ITENS = [
  { href: "/painel", rotulo: "Painel", Icone: IconePainel },
  { href: "/pecas", rotulo: "Peças", Icone: IconePecas },
  { href: "/canais", rotulo: "Canais", Icone: IconeCanais },
];

function ativo(caminho: string, href: string) {
  return caminho === href || caminho.startsWith(`${href}/`);
}

export function Menu() {
  const caminho = usePathname();

  return (
    <div className="hidden items-stretch gap-1 md:flex">
      {ITENS.map(({ href, rotulo, Icone }) => {
        const atual = ativo(caminho, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={atual ? "page" : undefined}
            className="relative inline-flex min-h-16 items-center gap-2 px-3 text-sm font-medium text-suave transition-colors hover:text-tinta aria-[current=page]:text-primaria"
          >
            <Icone className="size-4" />
            {rotulo}
            {atual && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-primaria" />}
          </Link>
        );
      })}
    </div>
  );
}

export function MenuInferior() {
  const caminho = usePathname();

  return (
    <nav
      aria-label="Principal"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-borda bg-superficie pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <div className="grid grid-cols-3">
        {ITENS.map(({ href, rotulo, Icone }) => {
          const atual = ativo(caminho, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={atual ? "page" : undefined}
              className="flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-medium text-suave aria-[current=page]:text-primaria"
            >
              <span
                className={`inline-flex size-9 items-center justify-center rounded-full ${
                  atual ? "bg-[#e8f1f8] dark:bg-nevoa" : ""
                }`}
              >
                <Icone className="size-5" />
              </span>
              {rotulo}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
