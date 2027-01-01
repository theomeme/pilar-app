"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, type ComponentProps } from "react";

/**
 * Menu que abre no cabeçalho. O cabeçalho continua na tela quando o vendedor troca de
 * página, então o menu precisa fechar, senão fica por cima do conteúdo novo.
 * O mesmo `name` faz um menu fechar quando o outro abre.
 */
export function MenuDoTopo(props: ComponentProps<"details">) {
  const menu = useRef<HTMLDetailsElement>(null);
  const caminho = usePathname();
  const caminhoNaTela = useRef(caminho);

  useEffect(() => {
    // Na primeira vez não fecha: o vendedor pode ter aberto o menu antes de o JavaScript carregar.
    if (caminhoNaTela.current === caminho) return;
    caminhoNaTela.current = caminho;
    menu.current?.removeAttribute("open");
  }, [caminho]);

  return <details ref={menu} name="menu-do-topo" {...props} />;
}
