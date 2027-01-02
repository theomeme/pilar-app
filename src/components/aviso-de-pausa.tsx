"use client";

import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { useActionState, useId } from "react";
import type { EstadoAviso } from "@/app/(app)/actions";
import { nomeCanal } from "@/lib/anuncio";
import { urlAnuncioSegura, type EstadoPausa, type PausaPendente } from "@/lib/pausas";
import { botaoSecundario, linkAcao, textoSuave } from "./estilos";
import { IdentidadeCanal } from "./identidade-canal";

export type ConfirmarPausa = (anuncioId: string, eventoId?: string) => Promise<EstadoAviso>;
export type TentarPausa = (eventoId: string, confirmarLoja: boolean) => Promise<EstadoAviso>;

const rotulos: Record<EstadoPausa, string> = {
  manual: "Pause no canal",
  andamento: "Pausa em andamento",
  conferir: "Confira este anúncio",
  pausado: "Pausado pelo Pilar",
  fora_do_ar: "Já estava fora do ar",
  informado: "Pausa informada por você",
  estoque_reposto: "Estoque reposto",
  pausado_com_estoque: "Anúncio pausado com estoque disponível",
};

const orientacoes: Record<string, string> = {
  conta_desconectada: "A conta do canal está desconectada.",
  sem_api: "A pausa deste anúncio é feita direto no canal.",
  automatica_desligada: "A pausa automática está desligada para este anúncio.",
  fora_do_corte: "Esta pendência surgiu antes de a pausa automática estar disponível para ela.",
  reconectar: "O Mercado Livre não autorizou a pausa. Reconecte sua conta.",
  outro_titular: "O anúncio não corresponde à loja vinculada. Confira no canal.",
  verificar_no_canal: "O Mercado Livre não confirmou a pausa. Confira no canal.",
  limite: "O Mercado Livre pediu mais tempo antes da próxima tentativa.",
  temporario: "O canal está demorando a responder. A pausa ainda não foi confirmada.",
  sem_confirmacao: "A pausa ainda não foi confirmada.",
};
const dataPausa = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });

function AcaoPausa({ rotulo, descricao, confirmarLoja, executar }: {
  rotulo: string;
  descricao: string;
  confirmarLoja?: boolean;
  executar: (confirmado: boolean) => Promise<EstadoAviso>;
}) {
  const [estado, enviar, enviando] = useActionState((_: EstadoAviso, dados: FormData) => executar(dados.has("loja")), undefined);
  return (
    <form action={enviar} className="flex flex-col items-start gap-2">
      {confirmarLoja && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="loja" required className="mt-1" />
          Confirmo que este anúncio pertence à loja vinculada.
        </label>
      )}
      <button type="submit" disabled={enviando} aria-describedby={descricao} className={botaoSecundario}>
        {enviando ? "Salvando..." : rotulo}
      </button>
      {estado?.erro && <p role="alert" className="text-sm text-erro">{estado.erro}</p>}
      {estado?.ok && <p role="status" className={textoSuave}>{estado.ok}</p>}
    </form>
  );
}

export function AvisoDePausa({ pausa, naFicha = false, selecionar = false, confirmar, tentar }: {
  pausa: PausaPendente;
  naFicha?: boolean;
  selecionar?: boolean;
  confirmar: ConfirmarPausa;
  tentar: TentarPausa;
}) {
  const idTitulo = useId();
  const { estado, evento_id: eventoId } = pausa;
  const emAberto = pausa.acao || estado === "andamento";
  const instante = pausa.data ? new Date(pausa.data) : null;
  const data = instante && Number.isFinite(instante.getTime()) ? dataPausa.format(instante) : null;
  const url = urlAnuncioSegura(pausa.url);
  const detalhe = emAberto ? orientacoes[pausa.motivo] : null;
  return (
    <li className={selecionar ? "rounded-lg border border-destaque bg-nevoa p-3" : "py-4 last:pb-0"}>
      <div className="flex items-start gap-3">
        <IdentidadeCanal canal={pausa.canal} />
        <div id={idTitulo} className="min-w-0 flex-1">
          {!naFicha && <p className="text-sm font-bold break-words">{pausa.titulo}</p>}
          <p className="text-xs text-suave">{[nomeCanal(pausa.canal), !emAberto && data].filter(Boolean).join(" · ")}</p>
          <p className="mt-1 text-sm font-semibold">{rotulos[estado]}</p>
        </div>
      </div>
      {pausa.ainda_ativo && <p className="mt-2 text-sm font-semibold">Ainda ativo</p>}
      {detalhe && <p className={`mt-2 ${textoSuave}`}>{detalhe}</p>}
      <div className="mt-2 flex flex-wrap items-start gap-x-4 gap-y-2">
        {(emAberto || estado === "pausado_com_estoque") && url && (
          <a href={url} target="_blank" rel="noreferrer" aria-describedby={idTitulo} className={`${linkAcao} min-h-11`}>
            Abrir anúncio <ExternalLink size={15} aria-hidden="true" />
          </a>
        )}
        {!emAberto && !naFicha && (
          <Link href={`/pecas/${pausa.peca_id}${eventoId ? `?pausa=${eventoId}` : ""}`}
            aria-describedby={idTitulo} className={`${linkAcao} min-h-11`}>Abrir peça</Link>
        )}
        {emAberto && pausa.reconectar && (
          <a href="/api/integracoes/mercadolivre/conectar" aria-describedby={idTitulo} className={`${linkAcao} min-h-11`}>Reconectar conta</a>
        )}
        {pausa.informar && (
          <AcaoPausa rotulo="Já pausei" descricao={idTitulo} executar={() => eventoId ? confirmar(pausa.anuncio_id, eventoId) : confirmar(pausa.anuncio_id)} />
        )}
        {pausa.tentar && eventoId && (
          <AcaoPausa rotulo="Tentar de novo" descricao={idTitulo} confirmarLoja={pausa.confirmar_loja}
            executar={(confirmado) => tentar(eventoId, confirmado)} />
        )}
      </div>
    </li>
  );
}
