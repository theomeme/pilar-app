"use client";

import { useActionState } from "react";
import type { EstadoCanal } from "@/app/(app)/painel/actions";
import { botaoSecundario } from "./estilos";

export function DesconectarMercadoLivre({
  action,
}: {
  action: () => Promise<EstadoCanal>;
}) {
  const [estado, enviar, enviando] = useActionState(action, undefined);

  return (
    <form action={enviar} className="flex flex-col gap-2">
      <button type="submit" disabled={enviando} className={botaoSecundario}>
        {enviando ? "Desconectando..." : "Desconectar"}
      </button>
      {estado?.erro && <p className="text-sm text-red-600 dark:text-red-400">{estado.erro}</p>}
    </form>
  );
}
