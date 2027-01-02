"use client";

import { useActionState } from "react";
import type { EstadoCanal } from "@/app/(app)/painel/actions";
import { botaoSecundario, cartao, subtitulo, textoSuave } from "./estilos";

export function PreferenciaAlertasPausa({ recebe, erro, salvar }: {
  recebe: boolean;
  erro: boolean;
  salvar: (estado: EstadoCanal, dados: FormData) => Promise<EstadoCanal>;
}) {
  const [estado, enviar, enviando] = useActionState(salvar, undefined);
  return (
    <section className={cartao} aria-labelledby="alertas-pausa-titulo">
      <h2 id="alertas-pausa-titulo" className={subtitulo}>Alertas de pausa</h2>
      {erro ? <p role="alert" className="mt-3 text-sm text-erro">Não foi possível carregar a preferência. Recarregue a página.</p> : (
        <form action={enviar} className="mt-3 flex flex-wrap items-center justify-between gap-4">
          <label className="inline-flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" name="alertas_pausa_email" defaultChecked={recebe} disabled={enviando} />
            Receber alertas de pausa por e-mail
          </label>
          <button type="submit" disabled={enviando} className={botaoSecundario}>
            {enviando ? "Salvando..." : "Salvar preferência"}
          </button>
          {estado?.erro && <p role="alert" className="w-full text-sm text-erro">{estado.erro}</p>}
          {estado?.ok && <p role="status" className={`w-full ${textoSuave}`}>{estado.ok}</p>}
        </form>
      )}
    </section>
  );
}
