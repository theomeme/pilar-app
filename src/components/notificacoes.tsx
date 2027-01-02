"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useId, type ReactNode } from "react";
import type { EstadoAviso } from "@/app/(app)/actions";
import { nomeCanal } from "@/lib/anuncio";
import type { AvisosDeVenda } from "@/lib/avisos-venda";
import type { PausasPendentes } from "@/lib/pausas";
import { botaoSecundario, linkAcao, textoSuave } from "./estilos";
import { IdentidadeCanal } from "./identidade-canal";
import { AvisoDePausa, type ConfirmarPausa, type TentarPausa } from "./aviso-de-pausa";
import { MenuDoTopo } from "./menu-do-topo";

type Confirmar = (id: string) => Promise<EstadoAviso>;

const painel = "absolute top-full z-10 rounded-lg border border-borda bg-superficie shadow-sm";

const dataVenda = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeZone: "America/Sao_Paulo" });

/** `link` recebe o id do título, para o leitor de tela dizer de qual peça é cada link. */
function Aviso({ canal, titulo, detalhe, texto, link, botao, confirmar }: {
  canal: string;
  titulo: string;
  detalhe?: string;
  texto?: string;
  link: (idTitulo: string) => ReactNode;
  botao: string;
  confirmar: () => Promise<EstadoAviso>;
}) {
  const idTitulo = useId();
  const [estado, enviar, enviando] = useActionState(confirmar, undefined);

  return (
    <li className="py-4 last:pb-0">
      <div className="flex items-start gap-3">
        <IdentidadeCanal canal={canal} />
        <div id={idTitulo} className="min-w-0 flex-1">
          <p className="text-sm font-bold break-words">{titulo}</p>
          <p className="text-xs text-suave">{[nomeCanal(canal), detalhe].filter(Boolean).join(" · ")}</p>
        </div>
      </div>
      {texto && <p className="mt-2 text-sm">{texto}</p>}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {link(idTitulo)}
        <form action={enviar} className="ml-auto">
          <button type="submit" disabled={enviando} aria-describedby={idTitulo} className={botaoSecundario}>
            {enviando ? "Salvando..." : botao}
          </button>
        </form>
      </div>
      {estado?.erro && <p role="alert" className="mt-2 text-sm text-erro">{estado.erro}</p>}
    </li>
  );
}

function Grupo({ rotulo, titulo, descricao, total, children }: {
  rotulo: string;
  titulo: string;
  descricao?: string;
  total: number;
  children: ReactNode[];
}) {
  return (
    <section aria-label={rotulo} className="not-first:mt-4 not-first:border-t not-first:border-borda not-first:pt-4">
      <p className="font-bold">{titulo}</p>
      {descricao && <p className={`mt-1 ${textoSuave}`}>{descricao}</p>}
      <ul className="mt-1 divide-y divide-borda">{children}</ul>
      {total > children.length && (
        <p className={`mt-4 border-t border-borda pt-4 ${textoSuave}`}>
          Mostrando {children.length} de {total}. Os próximos aparecem conforme você confirma.
        </p>
      )}
    </section>
  );
}

export function Notificacoes({ vendas, pausas, confirmarVenda, confirmarPausa, tentarPausa }: {
  vendas: AvisosDeVenda | null;
  pausas: PausasPendentes | null;
  confirmarVenda: Confirmar;
  confirmarPausa: ConfirmarPausa;
  tentarPausa: TentarPausa;
}) {
  const router = useRouter();
  const totalVendas = vendas?.total ?? 0;
  const totalPausas = pausas?.total ?? 0;
  const total = totalVendas + totalPausas;
  const temAvisos = Boolean(total || pausas?.lista.length || pausas?.recentes.length);
  const pendencias = [
    totalVendas > 0 && `${totalVendas} ${totalVendas === 1 ? "venda" : "vendas"} para conferir`,
    totalPausas > 0 && `${totalPausas} ${totalPausas === 1 ? "anúncio" : "anúncios"} para pausar`,
  ].filter(Boolean).join(" e ");

  return (
    // Com pendências, no celular o painel se alinha ao cabeçalho para caber na tela.
    <MenuDoTopo className={temAvisos ? "md:relative" : "relative"}
      onToggle={({ currentTarget }) => { if (currentTarget.open) router.refresh(); }}>
      <summary
        className="relative grid min-h-11 min-w-10 place-items-center text-destaque"
        aria-label={pendencias ? `Notificações: ${pendencias}` : "Notificações"}
      >
        <Bell size={21} aria-hidden="true" />
        {total > 0 && (
          <span aria-hidden="true" className="absolute top-0.5 right-0 grid h-5 min-w-5 place-items-center rounded-full bg-erro px-1 text-xs leading-none font-bold text-superficie">
            {total > 99 ? "99+" : total}
          </span>
        )}
      </summary>
      {temAvisos ? (
        <div className={`${painel} inset-x-4 max-h-[70dvh] overflow-y-auto p-4 md:inset-x-auto md:right-0 md:w-96`}>
          {vendas && totalVendas > 0 && (
            <Grupo
              rotulo="Vendas para conferir"
              titulo={`Confira ${totalVendas === 1 ? "esta venda" : "estas vendas"}`}
              total={totalVendas}
            >
              {vendas.lista.map(({ eventoId, pecaId, titulo, vendidoEm, texto }) => (
                <Aviso
                  key={eventoId}
                  canal="mercado_livre"
                  titulo={titulo}
                  detalhe={dataVenda.format(new Date(vendidoEm))}
                  texto={texto}
                  link={(idTitulo) => pecaId && (
                    <Link href={`/pecas/${pecaId}`} aria-describedby={idTitulo} className={`${linkAcao} min-h-11`}>Abrir peça</Link>
                  )}
                  botao="Entendi"
                  confirmar={() => confirmarVenda(eventoId)}
                />
              ))}
            </Grupo>
          )}
          {pausas && pausas.lista.length > 0 && (
            <Grupo rotulo="Anúncios para pausar"
              titulo={totalPausas > 0 ? "Anúncios sem estoque" : "Pausas em andamento"} total={totalPausas}>
              {pausas.lista.map((pausa) => (
                <AvisoDePausa key={pausa.evento_id ?? pausa.anuncio_id} pausa={pausa} confirmar={confirmarPausa} tentar={tentarPausa} />
              ))}
            </Grupo>
          )}
          {pausas && pausas.recentes.length > 0 && (
            <Grupo rotulo="Resoluções recentes" titulo="Resoluções recentes" total={pausas.recentes.length}>
              {pausas.recentes.map((pausa) => (
                <AvisoDePausa key={pausa.evento_id ?? pausa.anuncio_id} pausa={pausa} confirmar={confirmarPausa} tentar={tentarPausa} />
              ))}
            </Grupo>
          )}
          {!(vendas && pausas) && (
            <p className={`mt-4 border-t border-borda pt-4 ${textoSuave}`}>
              Não foi possível carregar todos os avisos. Recarregue a página.
            </p>
          )}
        </div>
      ) : (
        <p className={`${painel} right-0 w-52 p-4 text-sm`}>
          {vendas && pausas ? "Nenhuma notificação nova." : "Não foi possível carregar os avisos. Recarregue a página."}
        </p>
      )}
    </MenuDoTopo>
  );
}
