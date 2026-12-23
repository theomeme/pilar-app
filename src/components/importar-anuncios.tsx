"use client";

import { useActionState } from "react";
import type { EstadoCanal } from "@/app/(app)/painel/actions";
import { botao } from "./estilos";

export function ImportarAnuncios({
  action,
}: {
  action: () => Promise<EstadoCanal>;
}) {
  const [estado, enviar, enviando] = useActionState(action, undefined);

  return (
    <form action={enviar} className="flex flex-col gap-2">
      <button type="submit" disabled={enviando} className={botao}>
        {enviando ? "Importando..." : "Importar anúncios"}
      </button>
      {estado?.erro && <p className="text-sm text-red-600 dark:text-red-400">{estado.erro}</p>}
      {estado?.ok && <p className="text-sm text-emerald-700 dark:text-emerald-400">{estado.ok}</p>}
    </form>
  );
}
