"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";
import { confirmarPausa, reenviarPausa } from "@/app/(app)/actions";
import type { SituacaoPausa } from "@/lib/pausas";
import { botaoSecundario, linkAcao } from "./estilos";

const ORIGEM = {
  pausado_pelo_pilar: "Pausado pelo Pilar",
  ja_fora_do_ar: "Confirmado pelo Mercado Livre",
  confirmado_manualmente: "Confirmado por você",
  pausado_apos_reposicao: "Há estoque, mas o anúncio ficou pausado. Se quiser voltar a vender, reative no Mercado Livre.",
};

const ERROS_DE_ACESSO = new Set(["reconectar", "ml_401", "ml_403"]);

export function AtualizarPausas() {
  const router = useRouter();
  useEffect(() => {
    const intervalo = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 15_000);
    return () => clearInterval(intervalo);
  }, [router]);
  return null;
}

export function AcoesPausa({ pausa, liberada }: { pausa: SituacaoPausa; liberada: boolean }) {
  const [confirmacao, confirmar, confirmando] = useActionState(
    () => confirmarPausa(pausa.anuncio_id), undefined,
  );
  const [reenvio, reenviar, reenviando] = useActionState(
    () => reenviarPausa(pausa.anuncio_id), undefined,
  );
  const automatica = liberada && pausa.automatica;
  const acesso = pausa.erro && ERROS_DE_ACESSO.has(pausa.erro);

  if (!pausa.pendente) {
    return pausa.resultado ? <p className="text-xs text-suave">{ORIGEM[pausa.resultado]}</p> : null;
  }

  return (
    <div className="space-y-2 text-xs text-suave">
      <p>
        {automatica ? (pausa.erro ? "O Pilar vai tentar a pausa de novo." : "O Pilar vai processar a pausa.")
          : "Pause no canal e confirme aqui."}
      </p>
      {acesso && (
        <p>
          <Link href="/canais" className={linkAcao}>Reconecte o Mercado Livre em Canais</Link> para tentar de novo.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <form action={confirmar}>
          <button type="submit" className={botaoSecundario} disabled={confirmando || reenviando}>
            {confirmando ? "Confirmando..." : "Já pausei"}
          </button>
        </form>
        {liberada && pausa.reenviavel && !automatica && (
          <form action={reenviar}>
            <button type="submit" className={botaoSecundario} disabled={confirmando || reenviando}>
              {reenviando ? "Agendando..." : "Tentar pausa novamente"}
            </button>
          </form>
        )}
      </div>
      {(confirmacao?.erro || reenvio?.erro) && <p role="alert" className="text-erro">{confirmacao?.erro || reenvio?.erro}</p>}
    </div>
  );
}
