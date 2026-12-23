"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import type { EstadoCanal } from "@/app/(app)/painel/actions";
import { botao, botaoSecundario } from "./estilos";
import { IconeBaixar, IconeInfo, LogoCanal } from "./icones";

export function ImportarAnuncios({
  action,
  apelido,
  variante = "primario",
}: {
  action: () => Promise<EstadoCanal>;
  apelido?: string | null;
  variante?: "primario" | "secundario";
}) {
  const [estado, enviar, enviando] = useActionState(action, undefined);
  const [aberto, setAberto] = useState(false);
  const tituloId = useId();
  const cancelarRef = useRef<HTMLButtonElement>(null);
  const classeBotao = variante === "secundario" ? botaoSecundario : botao;

  useEffect(() => {
    if (estado?.ok) setAberto(false);
  }, [estado]);

  useEffect(() => {
    if (!aberto) return;
    cancelarRef.current?.focus();
    function onKeyDown(evento: KeyboardEvent) {
      if (evento.key === "Escape") setAberto(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [aberto]);

  return (
    <div className="flex flex-col gap-2">
      <button type="button" className={classeBotao} onClick={() => setAberto(true)}>
        <IconeBaixar className="size-4" />
        Importar anúncios
      </button>
      {!aberto && estado?.erro && <p className="text-sm text-erro">{estado.erro}</p>}
      {estado?.ok && <p className="text-sm text-sucesso">{estado.ok}</p>}

      {aberto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b1c2c]/55 p-4"
          onMouseDown={(evento) => {
            if (evento.target === evento.currentTarget) setAberto(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby={tituloId}
            className="w-full max-w-md rounded-2xl bg-superficie p-5 shadow-lg"
          >
            <div className="flex items-start justify-between gap-3">
              <h2 id={tituloId} className="flex items-center gap-2 text-lg font-semibold">
                <span className="inline-flex size-9 items-center justify-center rounded-full bg-[#e8f1f8] text-primaria">
                  <IconeBaixar className="size-4" />
                </span>
                Importar anúncios
              </h2>
              <button type="button" className="text-suave" aria-label="Fechar" onClick={() => setAberto(false)}>
                ×
              </button>
            </div>
            <div className="mt-4 flex items-center gap-3 rounded-xl bg-fundo p-3">
              <LogoCanal canal="mercado_livre" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">Mercado Livre</p>
                {apelido && <p className="truncate text-sm text-suave">{apelido}</p>}
              </div>
              <span className="rounded-full bg-sucesso-fundo px-2.5 py-0.5 text-xs font-medium text-sucesso">
                Conectado
              </span>
            </div>
            <p className="mt-4 text-sm">Os anúncios desta conta vão para o catálogo.</p>
            <p className="text-sm">O Pilar vai atualizar as peças já vinculadas.</p>
            <p className="mt-3 flex gap-2 rounded-lg bg-[#e8f1f8] p-3 text-sm text-primaria dark:bg-nevoa">
              <IconeInfo className="mt-0.5 size-4 shrink-0" />
              <span>
                <strong>O Pilar não importa o custo unitário.</strong> Informe o custo na ficha de cada peça.
              </span>
            </p>
            {estado?.erro && <p className="mt-3 text-sm text-erro">{estado.erro}</p>}
            <form action={enviar} className="mt-5 flex justify-end gap-3">
              <button
                ref={cancelarRef}
                type="button"
                className="px-3 text-sm font-semibold text-primaria"
                onClick={() => setAberto(false)}
              >
                Cancelar
              </button>
              <button type="submit" disabled={enviando} className={botao}>
                <IconeBaixar className="size-4" />
                {enviando ? "Importando..." : "Importar anúncios"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
