"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from "react";

const SELETOR_FOCO = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex="0"]';

export function Dialogo({
  titulo,
  icone,
  descricao,
  largura = "max-w-[540px]",
  ocupado = false,
  fechar,
  children,
}: {
  titulo: string;
  icone?: ReactNode;
  descricao?: string;
  largura?: string;
  ocupado?: boolean;
  fechar: () => void;
  children: ReactNode;
}) {
  const id = useId();
  const caixa = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const retorno = document.activeElement;
    const alvo = caixa.current?.querySelector<HTMLElement>("[data-foco-inicial]")
      ?? caixa.current?.querySelector<HTMLElement>(SELETOR_FOCO);
    alvo?.focus();
    return () => {
      if (retorno instanceof HTMLElement) retorno.focus();
    };
  }, []);

  useEffect(() => {
    function fecharComEscape(evento: globalThis.KeyboardEvent) {
      if (evento.key === "Escape" && !ocupado) {
        evento.preventDefault();
        fechar();
      }
    }
    document.addEventListener("keydown", fecharComEscape);
    return () => document.removeEventListener("keydown", fecharComEscape);
  }, [fechar, ocupado]);

  function manterFoco(evento: KeyboardEvent<HTMLDivElement>) {
    if (evento.key !== "Tab") return;

    const focaveis = caixa.current?.querySelectorAll<HTMLElement>(SELETOR_FOCO);
    if (!focaveis?.length) return;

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

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-[#192c40]/55 p-4"
      onMouseDown={(evento) => {
        if (evento.target === evento.currentTarget && !ocupado) fechar();
      }}
    >
      <div
        ref={caixa}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        aria-describedby={descricao ? `${id}-descricao` : undefined}
        onKeyDown={manterFoco}
        className={`w-full rounded-[20px] border border-borda bg-superficie p-5 sm:p-8 ${largura}`}
      >
        <div className="flex items-center gap-3">
          {icone && (
            <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-full bg-nevoa text-destaque">
              {icone}
            </span>
          )}
          <h2 id={id} className="flex-1 text-xl font-bold">{titulo}</h2>
          <button type="button" disabled={ocupado} onClick={fechar} aria-label="Fechar" className="grid size-9 shrink-0 place-items-center rounded-lg text-suave hover:bg-nevoa">
            <X size={19} aria-hidden="true" />
          </button>
        </div>
        {descricao && <p id={`${id}-descricao`} className="mt-3 text-sm leading-relaxed text-suave">{descricao}</p>}
        {children}
      </div>
    </div>
  );
}
