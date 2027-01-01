"use client";

import { useActionState, useId, type ReactNode } from "react";
import type { EstadoCanal } from "@/app/(app)/painel/actions";
import type { PontoDePartida } from "@/lib/escolha-vendas";
import type { OpcaoSincronizacao } from "@/lib/sincronizacao/opcoes";
import { EscolherVendasBaixa } from "./escolher-vendas-baixa";
import { botaoSecundario, linkAcao, selo } from "./estilos";

type Configurar = (opcao: OpcaoSincronizacao, ligar: boolean) => Promise<EstadoCanal>;
type LigarBaixa = (desdeAgora: boolean) => Promise<EstadoCanal>;
type AcaoDeTeste = () => Promise<EstadoCanal>;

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

function Opcao({ opcao, ligada, configurar, ligarBaixa, ponto, temAnuncios, children }: {
  opcao: OpcaoSincronizacao;
  ligada: boolean;
  configurar: Configurar;
  ligarBaixa: LigarBaixa;
  ponto: PontoDePartida;
  temAnuncios: boolean;
  children?: ReactNode;
}) {
  const idTexto = useId();
  const [estado, enviar, enviando] = useActionState(() => configurar(opcao, !ligada), undefined);
  const { nome, descricao } = TEXTOS[opcao];
  const escolherVendas = opcao === "vendas" && !ligada;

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
        {escolherVendas ? (
          <EscolherVendasBaixa ligar={ligarBaixa} ponto={ponto} temAnuncios={temAnuncios} descritoPor={idTexto} />
        ) : (
          <form action={enviar} className="shrink-0">
            <button type="submit" disabled={enviando} aria-describedby={idTexto} className={botaoSecundario}>
              {enviando ? "Salvando..." : ligada ? "Desligar" : "Ligar"}
            </button>
          </form>
        )}
      </div>
      {children}
      {estado?.erro && <p role="alert" className="mt-2 text-sm text-erro">{estado.erro}</p>}
    </li>
  );
}

function SituacaoDasVendas({ ligada, conferidasEm, erro }: {
  ligada: boolean;
  conferidasEm?: string | null;
  erro?: string | null;
}) {
  if (!ligada) return null;
  const semAcesso = erro === "sem_permissao" || erro === "reconectar";
  return (
    <>
      {(conferidasEm || !erro) && (
        <p className="mt-1 text-sm text-suave">
          {conferidasEm ? `Vendas conferidas até ${conferidasEm}.` : "A primeira conferência leva alguns minutos."}
        </p>
      )}
      {erro && (
        <p role="alert" className="mt-1 text-sm text-erro">
          {semAcesso
            ? "O Pilar não conseguiu acessar suas vendas. Reconecte a conta do Mercado Livre."
            : "A última conferência falhou. O Pilar tenta de novo em alguns minutos."}
        </p>
      )}
    </>
  );
}

function BotaoDeTeste({ nome, enviandoNome, acao }: { nome: string; enviandoNome: string; acao: AcaoDeTeste }) {
  const [estado, enviar, enviando] = useActionState(acao, undefined);

  return (
    <form action={enviar} className="flex flex-wrap items-center gap-x-4 text-sm">
      <button type="submit" disabled={enviando} className={`${linkAcao} min-h-10`}>{enviando ? enviandoNome : nome}</button>
      {estado?.ok && <p role="status" className="text-sucesso">{estado.ok}</p>}
      {estado?.erro && <p role="alert" className="text-erro">{estado.erro}</p>}
    </form>
  );
}

export function SincronizacaoMercadoLivre({
  opcoes,
  vendasConferidasEm,
  ultimoErro,
  configurar,
  ligarBaixa,
  ponto,
  temAnuncios,
  testes,
}: {
  opcoes: { opcao: OpcaoSincronizacao; ligada: boolean }[];
  vendasConferidasEm?: string | null;
  /** O código que a última conferência das vendas gravou. */
  ultimoErro?: string | null;
  configurar: Configurar;
  ligarBaixa: LigarBaixa;
  ponto: PontoDePartida;
  temAnuncios: boolean;
  /** Só no Mercado Livre simulado, que não tem vendas de verdade nem agendamento. */
  testes?: { sincronizarAgora: AcaoDeTeste; simularVenda: AcaoDeTeste; simularVendaAnterior: AcaoDeTeste };
}) {
  return (
    <div className="divide-y divide-borda border-b border-borda">
      <ul className="divide-y divide-borda">
        {opcoes.map(({ opcao, ligada }) => (
          <Opcao
            key={opcao}
            opcao={opcao}
            ligada={ligada}
            configurar={configurar}
            ligarBaixa={ligarBaixa}
            ponto={ponto}
            temAnuncios={temAnuncios}
          >
            {opcao === "vendas" && (
              <SituacaoDasVendas ligada={ligada} conferidasEm={vendasConferidasEm} erro={ultimoErro} />
            )}
          </Opcao>
        ))}
      </ul>
      {testes && (
        <div className="flex flex-wrap gap-x-6 py-2">
          <BotaoDeTeste nome="Sincronizar agora" enviandoNome="Sincronizando..." acao={testes.sincronizarAgora} />
          {opcoes.some(({ opcao }) => opcao === "vendas") && (
            <>
              <BotaoDeTeste nome="Simular venda no Mercado Livre" enviandoNome="Simulando..." acao={testes.simularVenda} />
              <BotaoDeTeste nome="Simular venda anterior" enviandoNome="Simulando..." acao={testes.simularVendaAnterior} />
            </>
          )}
        </div>
      )}
    </div>
  );
}
