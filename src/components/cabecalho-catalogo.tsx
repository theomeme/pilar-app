import { Download, Plus } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { botao, botaoSecundario, titulo } from "./estilos";

export function CabecalhoCatalogo({ children, importar }: { children: ReactNode; importar?: ReactNode }) {
  return (
    <div className="flex min-h-[42px] items-center justify-between gap-3 md:min-h-12">
      <h1 className={titulo}>{children}</h1>
      <div className="flex items-center gap-3">
        <div className="hidden md:block">
          {importar ?? (
            <Link href="/canais?importar=1" className={botaoSecundario}>
              <Download size={17} aria-hidden="true" />
              Importar anúncios
            </Link>
          )}
        </div>
        <Link href="/pecas/nova" className={botao}>
          <Plus size={19} aria-hidden="true" />
          Nova peça
        </Link>
      </div>
    </div>
  );
}
