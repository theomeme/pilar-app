"use client";

import { useActionState, useId } from "react";
import type { EstadoCanal } from "@/app/(app)/painel/actions";
import type { OpcaoSincronizacao } from "@/lib/sincronizacao/opcoes";
import { botaoSecundario, linkAcao, selo } from "./estilos";

type Configurar = (opcao: OpcaoSincronizacao, ligar: boolean) => Promise<EstadoCanal>;

const TEXTOS: Record<OpcaoSincronizacao, { nome: string; descricao: string }> = {
  vendas: {
    nome: "Baixa automática",
    descricao: "Cada venda paga no Mercado Livre baixa o estoque da peça no Pilar.",
  },
  pausa: {
    nome: "Pausa automática",
    descricao: "Quando uma peça fica sem estoque, o Pilar pausa os anúncios dela no Mercado Livre.",
  },
};

function Opcao({ opcao, ligada, configurar }: { opcao: OpcaoSincronizacao; ligada: boolean; configurar: Configurar }) {
  const idTexto = useId();
  const [estado, enviar, enviando] = useActionState(() => configurar(opcao, !ligada), undefined);
  const { nome, descricao } = TEXTOS[opcao];

  return (
    <li className="py-4">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 id={idTexto} className="text-sm font-bold">{nome}</h3>
            <span role="status" className={ligada ? selo.sucesso : selo.neutro}>{ligada ? "Ligada" : "Desligada"}</span>
          </div>
          <p className="mt-1 text-sm text-suave">{descricao}</p>
        </div>
        <form action={enviar} className="shrink-0">
          <button type="submit" disabled={enviando} aria-describedby={idTexto} className={botaoSecundario}>
            {enviando ? "Salvando..." : ligada ? "Desligar" : "Ligar"}
          </button>
        </form>
      </div>
      {estado?.erro && <p role="alert" className="mt-2 text-sm text-erro">{estado.erro}</p>}
    </li>
  );
}

function SincronizarAgora({ sincronizar }: { sincronizar: () => Promise<EstadoCanal> }) {
  const [estado, enviar, enviando] = useActionState(sincronizar, undefined);

  return (
    <form action={enviar} className="flex flex-wrap items-center gap-x-4 py-2 text-sm">
      <button type="submit" disabled={enviando} className={`${linkAcao} min-h-10`}>
        {enviando ? "Sincronizando..." : "Sincronizar agora"}
      </button>
      {estado?.ok && <p role="status" className="text-sucesso">{estado.ok}</p>}
      {estado?.erro && <p role="alert" className="text-erro">{estado.erro}</p>}
    </form>
  );
}

export function SincronizacaoMercadoLivre({ opcoes, configurar, sincronizar }: {
  opcoes: { opcao: OpcaoSincronizacao; ligada: boolean }[];
  configurar: Configurar;
  /** Só no Mercado Livre simulado, que não tem agendamento. */
  sincronizar?: () => Promise<EstadoCanal>;
}) {
  return (
    <div className="divide-y divide-borda border-b border-borda">
      <ul className="divide-y divide-borda">
        {opcoes.map(({ opcao, ligada }) => (
          <Opcao key={opcao} opcao={opcao} ligada={ligada} configurar={configurar} />
        ))}
      </ul>
      {sincronizar && <SincronizarAgora sincronizar={sincronizar} />}
    </div>
  );
}
