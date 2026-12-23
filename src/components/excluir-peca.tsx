"use client";

import { useEffect, useId, useRef, useState } from "react";
import { botaoPerigo, botaoSecundario, cartao } from "./estilos";
import { IconeLixeira } from "./icones";

export function ExcluirPeca({
  action,
  titulo,
}: {
  action: (formData: FormData) => void | Promise<void>;
  titulo: string;
}) {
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
    <div>
      <button
        ref={gatilhoRef}
        type="button"
        className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-erro hover:underline"
        onClick={() => setAberto(true)}
      >
        <IconeLixeira className="size-4" />
        Excluir peça
      </button>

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
            className={`${cartao} w-full max-w-md shadow-lg`}
          >
            <h2 id={tituloId} className="text-lg font-semibold">
              Excluir {titulo}?
            </h2>
            <p id={descricaoId} className="mt-2 text-sm text-suave">
              Esta exclusão não tem volta. A peça some do catálogo e não dá para recuperá-la.
            </p>
            <div className="mt-4 flex flex-wrap justify-end gap-3">
              <button
                ref={cancelarRef}
                type="button"
                className={`${botaoSecundario} focus:outline focus:outline-2 focus:outline-offset-2 focus:outline-destaque`}
                onClick={fechar}
              >
                Cancelar
              </button>
              <form action={action}>
                <button
                  type="submit"
                  className={`${botaoPerigo} focus:outline focus:outline-2 focus:outline-offset-2 focus:outline-erro`}
                >
                  Excluir
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
