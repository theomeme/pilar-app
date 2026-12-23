"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITENS = [
  { href: "/painel", rotulo: "Painel" },
  { href: "/pecas", rotulo: "Peças" },
];

export function Menu() {
  const caminho = usePathname();

  return ITENS.map(({ href, rotulo }) => {
    const atual = caminho === href || caminho.startsWith(`${href}/`);
    return (
      <Link
        key={href}
        href={href}
        aria-current={atual ? "page" : undefined}
        className="inline-flex min-h-11 items-center rounded-full px-3 font-medium text-suave transition-colors hover:text-tinta aria-[current=page]:bg-nevoa aria-[current=page]:text-tinta sm:px-4"
      >
        {rotulo}
      </Link>
    );
  });
}
