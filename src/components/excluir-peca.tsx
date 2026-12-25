"use client";

import { Trash2 } from "lucide-react";
import { useActionState, useState } from "react";
import type { Estado } from "@/app/(app)/pecas/actions";
import { Dialogo } from "./dialogo";
import { botaoPerigo, botaoTexto } from "./estilos";

export function ExcluirPeca({ action, titulo }: { action: () => Promise<Estado>; titulo: string }) {
  const [aberto, setAberto] = useState(false);
  const [estado, enviar, enviando] = useActionState(() => action(), undefined);

  return (
    <>
      <button
        type="button"
        className="inline-flex min-h-11 shrink-0 items-center gap-2 text-sm font-bold text-erro hover:underline"
        onClick={(evento) => {
          evento.currentTarget.focus();
          setAberto(true);
        }}
      >
        <Trash2 size={17} aria-hidden="true" />
        Excluir peça
      </button>
      {aberto && (
        <Dialogo
          titulo={`Excluir ${titulo}?`}
          descricao="Esta exclusão não tem volta. A peça some do catálogo e não dá para recuperá-la."
          ocupado={enviando}
          fechar={() => setAberto(false)}
        >
          {estado?.erro && <p role="alert" className="mt-3 text-sm text-erro">{estado.erro}</p>}
          <form action={enviar} className="mt-5 flex flex-wrap justify-end gap-3">
            <button data-foco-inicial type="button" disabled={enviando} className={botaoTexto} onClick={() => setAberto(false)}>
              Cancelar
            </button>
            <button type="submit" disabled={enviando} className={botaoPerigo}>
              {enviando ? "Excluindo..." : "Excluir"}
            </button>
          </form>
        </Dialogo>
      )}
    </>
  );
}
