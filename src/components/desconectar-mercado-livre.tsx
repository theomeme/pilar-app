"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import type { EstadoCanal } from "@/app/(app)/painel/actions";
import { botaoPerigo, botaoSecundario, cartao } from "./estilos";

export function DesconectarMercadoLivre({
  action,
}: {
  action: () => Promise<EstadoCanal>;
}) {
  const [estado, enviar, enviando] = useActionState(action, undefined);
  const [aberto, setAberto] = useState(false);
  const tituloId = useId();
  const descricaoId = useId();
  const dialogoRef = useRef<HTMLDivElement>(null);
  const cancelarRef = useRef<HTMLButtonElement>(null);
  const gatilhoRef = useRef<HTMLButtonElement>(null);

  function fechar() {
    setAberto(false);
    gatilhoRef.current?.focus();
  }

  useEffect(() => {
    if (!aberto) return;
    cancelarRef.current?.focus();

    function onKeyDown(evento: KeyboardEvent) {
      if (evento.key === "Escape") {
        evento.preventDefault();
        setAberto(false);
        gatilhoRef.current?.focus();
        return;
      }
      if (evento.key !== "Tab" || !dialogoRef.current) return;

      const focaveis = [
        ...dialogoRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ];
      if (focaveis.length === 0) return;
      const primeiro = focaveis[0];
      const ultimo = focaveis[focaveis.length - 1];
      if (evento.shiftKey && document.activeElement === primeiro) {
        evento.preventDefault();
        ultimo.focus();
      } else if (!evento.shiftKey && document.activeElement === ultimo) {
        evento.preventDefault();
        primeiro.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [aberto]);

  return (
    <div className="flex flex-col gap-2">
      <button
        ref={gatilhoRef}
        type="button"
        className={botaoSecundario}
        onClick={() => setAberto(true)}
      >
        Desconectar
      </button>
      {estado?.erro && <p className="text-sm text-red-600 dark:text-red-400">{estado.erro}</p>}

      {aberto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onMouseDown={(evento) => {
            if (evento.target === evento.currentTarget) fechar();
          }}
        >
          <div
            ref={dialogoRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={tituloId}
            aria-describedby={descricaoId}
            className={`${cartao} w-full max-w-md bg-white shadow-lg dark:bg-neutral-950`}
          >
            <h2 id={tituloId} className="text-lg font-semibold">
              Desconectar o Mercado Livre?
            </h2>
            <p id={descricaoId} className="mt-2 text-sm text-neutral-700 dark:text-neutral-300">
              Os anúncios importados continuam no Pilar. Dá para conectar de novo depois.
            </p>
            <div className="mt-4 flex flex-wrap justify-end gap-3">
              <button
                ref={cancelarRef}
                type="button"
                className={`${botaoSecundario} focus:outline focus:outline-2 focus:outline-offset-2 focus:outline-neutral-900 dark:focus:outline-white`}
                onClick={fechar}
              >
                Cancelar
              </button>
              <form action={enviar}>
                <button
                  type="submit"
                  disabled={enviando}
                  className={`${botaoPerigo} focus:outline focus:outline-2 focus:outline-offset-2 focus:outline-red-800 dark:focus:outline-red-200`}
                >
                  {enviando ? "Desconectando..." : "Desconectar"}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
