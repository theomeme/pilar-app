"use client";

import { Box, LayoutGrid, Store } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const ITENS = [
  { href: "/painel", rotulo: "Painel", Icone: LayoutGrid },
  { href: "/pecas", rotulo: "Peças", Icone: Box },
  { href: "/canais", rotulo: "Canais", Icone: Store },
];

export function Menu() {
  const caminho = usePathname();

  return (
    <nav
      aria-label="Navegação principal"
      className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-3 border-t border-borda bg-superficie px-2 pb-[env(safe-area-inset-bottom)] md:static md:flex md:h-full md:border-0 md:p-0 lg:gap-7"
    >
      {ITENS.map(({ href, rotulo, Icone }) => {
        const atual = caminho === href || caminho.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={atual ? "page" : undefined}
            className="group flex min-h-[77px] flex-col items-center justify-center gap-1.5 text-xs text-suave hover:text-destaque aria-[current=page]:font-bold aria-[current=page]:text-destaque md:min-h-0 md:min-w-[104px] md:flex-row md:gap-2 md:border-b-2 md:border-transparent md:px-3 md:text-sm md:aria-[current=page]:border-primaria"
          >
            <span className="grid h-8 w-16 place-items-center rounded-full group-aria-[current=page]:bg-selecao md:h-auto md:w-auto md:group-aria-[current=page]:bg-transparent">
              <Icone className="size-[21px] md:size-[18px]" aria-hidden="true" />
            </span>
            {rotulo}
          </Link>
        );
      })}
    </nav>
  );
}
