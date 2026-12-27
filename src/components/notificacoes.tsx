"use client";

import { Bell, ExternalLink } from "lucide-react";
import { useActionState, useId } from "react";
import type { EstadoPausa } from "@/app/(app)/actions";
import { nomeCanal } from "@/lib/anuncio";
import type { PausaPendente, PausasPendentes } from "@/lib/pausas";
import { botaoSecundario, linkAcao, textoSuave } from "./estilos";
import { IdentidadeCanal } from "./identidade-canal";

type ConfirmarPausa = (anuncioId: string) => Promise<EstadoPausa>;

const painel = "absolute top-full z-10 rounded-lg border border-borda bg-superficie shadow-sm";

function ItemPausa({ pausa, confirmarPausa }: { pausa: PausaPendente; confirmarPausa: ConfirmarPausa }) {
  const idTitulo = useId();
  const [estado, enviar, enviando] = useActionState(() => confirmarPausa(pausa.anuncioId), undefined);

  return (
    <li className="py-4 last:pb-0">
      <div className="flex items-start gap-3">
        <IdentidadeCanal canal={pausa.canal} />
        <div id={idTitulo} className="min-w-0 flex-1">
          <p className="text-sm font-bold break-words">{pausa.titulo}</p>
          <p className="text-xs text-suave">{nomeCanal(pausa.canal)}</p>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {pausa.url && (
          <a href={pausa.url} target="_blank" rel="noreferrer" aria-describedby={idTitulo} className={`${linkAcao} min-h-11`}>
            Abrir anúncio
            <ExternalLink size={15} aria-hidden="true" />
          </a>
        )}
        <form action={enviar} className="ml-auto">
          <button type="submit" disabled={enviando} aria-describedby={idTitulo} className={botaoSecundario}>
            {enviando ? "Salvando..." : "Já pausei"}
          </button>
        </form>
      </div>
      {estado?.erro && <p role="alert" className="mt-2 text-sm text-erro">{estado.erro}</p>}
    </li>
  );
}

export function Notificacoes({ pausas, confirmarPausa }: {
  pausas: PausasPendentes | null;
  confirmarPausa: ConfirmarPausa;
}) {
  const total = pausas?.total ?? 0;

  return (
    // Com pendências, no celular o painel se alinha ao cabeçalho para caber na tela.
    // O mesmo `name` do menu da conta faz um fechar quando o outro abre.
    <details name="menu-do-topo" className={total ? "md:relative" : "relative"}>
      <summary
        className="relative grid min-h-11 min-w-10 place-items-center text-destaque"
        aria-label={total ? `Notificações: ${total} ${total === 1 ? "anúncio" : "anúncios"} para pausar` : "Notificações"}
      >
        <Bell size={21} aria-hidden="true" />
        {total > 0 && (
          <span aria-hidden="true" className="absolute top-0.5 right-0 grid h-5 min-w-5 place-items-center rounded-full bg-erro px-1 text-xs leading-none font-bold text-superficie">
            {total > 99 ? "99+" : total}
          </span>
        )}
      </summary>
      {pausas && total > 0 ? (
        <section aria-label="Anúncios para pausar" className={`${painel} inset-x-4 max-h-[70dvh] overflow-y-auto p-4 md:inset-x-auto md:right-0 md:w-96`}>
          <p className="font-bold">Pause {total === 1 ? "este anúncio" : "estes anúncios"}</p>
          <p className={`mt-1 ${textoSuave}`}>A peça está sem estoque, mas o anúncio continua ativo.</p>
          <ul className="mt-1 divide-y divide-borda">
            {pausas.lista.map((pausa) => (
              <ItemPausa key={pausa.anuncioId} pausa={pausa} confirmarPausa={confirmarPausa} />
            ))}
          </ul>
          {total > pausas.lista.length && (
            <p className={`mt-4 border-t border-borda pt-4 ${textoSuave}`}>
              Mostrando {pausas.lista.length} de {total}. Os próximos aparecem conforme você confirma.
            </p>
          )}
        </section>
      ) : (
        <p className={`${painel} right-0 w-52 p-4 text-sm`}>
          {pausas ? "Nenhuma notificação nova." : "Não foi possível carregar os avisos. Recarregue a página."}
        </p>
      )}
    </details>
  );
}
