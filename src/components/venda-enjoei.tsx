"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import type { Estado } from "@/app/(app)/pecas/actions";
import { reais } from "@/lib/dinheiro";
import { botao, campo, cartao, textoSuave } from "./estilos";
import { IconeCheck, IconeEtiqueta, IconeInfo, MiniaturaPeca } from "./icones";

export function VendaEnjoei({
  action,
  semEstoque,
  titulo,
  sku,
  quantidade,
  precoAnunciado,
}: {
  action: (estado: Estado, formData: FormData) => Promise<Estado>;
  semEstoque: boolean;
  titulo: string;
  sku?: string | null;
  quantidade: number;
  precoAnunciado: number | null;
}) {
  const [estado, enviar, enviando] = useActionState(action, undefined);
  const [aberto, setAberto] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const tituloId = useId();
  const dialogoRef = useRef<HTMLDivElement>(null);
  const cancelarRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (estado?.ok) {
      setAberto(false);
      setToast(estado.ok);
    }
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
    <>
      <section className={cartao}>
        <h2 className="text-lg font-semibold">Venda no Enjoei</h2>
        <p className={`mt-1 ${textoSuave}`}>
          {semEstoque
            ? "Venda registrada. Confira se os anúncios estão pausados."
            : "Registre a venda para dar baixa em uma unidade do estoque."}
        </p>
        <dl className="mt-4 space-y-2 text-sm">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-suave">{semEstoque ? "Preço de venda" : "Preço anunciado"}</dt>
            <dd className="font-semibold">{precoAnunciado == null ? "Sem preço" : reais(precoAnunciado)}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-suave">Estoque atual</dt>
            <dd className="font-semibold">
              {quantidade} {quantidade === 1 ? "unidade" : "unidades"}
            </dd>
          </div>
        </dl>
        {semEstoque ? (
          <button
            type="button"
            disabled
            className="mt-5 inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-nevoa px-4 text-sm font-semibold text-suave"
          >
            Sem estoque
          </button>
        ) : (
          <button type="button" className={`${botao} mt-5 w-full`} onClick={() => setAberto(true)}>
            <IconeEtiqueta className="size-4" />
            Vendi no Enjoei
          </button>
        )}
        {estado?.erro && <p className="mt-3 text-sm text-erro">{estado.erro}</p>}
      </section>

      {aberto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b1c2c]/55 p-4"
          onMouseDown={(evento) => {
            if (evento.target === evento.currentTarget) setAberto(false);
          }}
        >
          <div
            ref={dialogoRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={tituloId}
            className="w-full max-w-md rounded-2xl bg-superficie p-5 shadow-lg"
          >
            <div className="flex items-start justify-between gap-3">
              <h2 id={tituloId} className="flex items-center gap-2 text-lg font-semibold">
                <IconeEtiqueta className="size-5 text-primaria" />
                Registrar venda
              </h2>
              <button type="button" className="text-suave" aria-label="Fechar" onClick={() => setAberto(false)}>
                ×
              </button>
            </div>
            <div className="mt-4 flex items-center gap-3 rounded-xl bg-fundo p-3">
              <MiniaturaPeca />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{titulo}</p>
                <p className="text-sm text-suave">
                  {[sku, "Enjoei"].filter(Boolean).join(" · ")}
                </p>
              </div>
              <p className="text-sm text-suave">
                {quantidade} {quantidade === 1 ? "unidade" : "unidades"}
              </p>
            </div>
            <form action={enviar} className="mt-4">
              <label className="flex flex-col gap-1.5 text-sm font-medium">
                Preço de venda
                <input
                  name="preco"
                  inputMode="decimal"
                  placeholder="0,00"
                  defaultValue={precoAnunciado != null ? reais(precoAnunciado) : ""}
                  className={campo}
                  aria-label="Preço de venda (R$)"
                />
              </label>
              {quantidade === 1 && (
                <p className="mt-3 flex gap-2 rounded-lg bg-[#e8f1f8] p-3 text-sm text-primaria dark:bg-nevoa">
                  <IconeInfo className="mt-0.5 size-4 shrink-0" />
                  <span>
                    <strong>Esta é a última unidade.</strong> Confira se os outros anúncios estão pausados.
                  </span>
                </p>
              )}
              {estado?.erro && <p className="mt-3 text-sm text-erro">{estado.erro}</p>}
              <div className="mt-5 flex justify-end gap-3">
                <button
                  ref={cancelarRef}
                  type="button"
                  className="px-3 text-sm font-semibold text-primaria"
                  onClick={() => setAberto(false)}
                >
                  Cancelar
                </button>
                <button type="submit" disabled={enviando} className={botao}>
                  <IconeCheck className="size-4" />
                  {enviando ? "Registrando..." : "Confirmar venda"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 z-50 flex w-[min(28rem,calc(100%-2rem))] -translate-x-1/2 items-center gap-3 rounded-xl bg-painel px-4 py-3 text-sm text-white shadow-lg md:bottom-6"
        >
          <span className="inline-flex size-6 items-center justify-center rounded-full bg-sucesso text-white">
            <IconeCheck className="size-4" />
          </span>
          <p className="flex-1">{toast}</p>
          <button type="button" aria-label="Fechar aviso" onClick={() => setToast(null)}>
            ×
          </button>
        </div>
      )}
    </>
  );
}
