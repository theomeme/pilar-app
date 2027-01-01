"use client";

import { useActionState, useState } from "react";
import type { EstadoCanal } from "@/app/(app)/painel/actions";
import { Dialogo } from "./dialogo";
import { botaoPerigo, botaoTexto } from "./estilos";

export function DesconectarMercadoLivre({ action, sincronizando }: {
  action: () => Promise<EstadoCanal>;
  /** Alguma opção da sincronização automática está ligada. */
  sincronizando: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [estado, enviar, enviando] = useActionState(async () => {
    const resultado = await action();
    if (resultado?.ok) setAberto(false);
    return resultado;
  }, undefined);

  return (
    <>
      <button type="button" className="min-h-10 text-sm font-bold text-erro hover:underline" onClick={(evento) => {
        evento.currentTarget.focus();
        setAberto(true);
      }}>
        Desconectar conta
      </button>
      {aberto && (
        <Dialogo
          titulo="Desconectar o Mercado Livre?"
          descricao={sincronizando
            ? "Os anúncios importados continuam no Pilar, mas a baixa automática para de funcionar. Dá para conectar de novo depois."
            : "Os anúncios importados continuam no Pilar. Dá para conectar de novo depois."}
          ocupado={enviando}
          fechar={() => setAberto(false)}
        >
          {estado?.erro && <p role="alert" className="mt-3 text-sm text-erro">{estado.erro}</p>}
          <form action={enviar} className="mt-5 flex flex-wrap justify-end gap-3">
            <button data-foco-inicial type="button" disabled={enviando} className={botaoTexto} onClick={() => setAberto(false)}>
              Cancelar
            </button>
            <button type="submit" disabled={enviando} className={botaoPerigo}>
              {enviando ? "Desconectando..." : "Desconectar"}
            </button>
          </form>
        </Dialogo>
      )}
    </>
  );
}
