"use client";

import { Check, Info, Tag } from "lucide-react";
import { useActionState, useState } from "react";
import type { Estado } from "@/app/(app)/pecas/actions";
import { centavosParaCampo, reais } from "@/lib/dinheiro";
import { enviarSemLimpar } from "@/lib/enviar-formulario";
import { unidades } from "@/lib/pecas";
import { AvisoFlutuante } from "./aviso-flutuante";
import { Dialogo } from "./dialogo";
import { botao, botaoTexto, cartao, subtitulo, textoSuave } from "./estilos";
import { MiniaturaPeca } from "./lista-pecas";

type Venda = { bruto_centavos: number; vendido_em: string };

const dataVenda = new Intl.DateTimeFormat("pt-BR", { day: "numeric", month: "long", timeZone: "America/Sao_Paulo" });

export function VendaEnjoei({
  action,
  titulo,
  sku,
  quantidade,
  preco,
  foto,
  venda,
  erroVenda = false,
  pausaAutomatica = false,
}: {
  action: (estado: Estado, formData: FormData) => Promise<Estado>;
  titulo: string;
  sku: string | null;
  quantidade: number;
  preco: number | null;
  foto: string | null;
  venda?: Venda | null;
  erroVenda?: boolean;
  pausaAutomatica?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [aviso, setAviso] = useState<string>();
  const [estado, enviar, enviando] = useActionState(async (anterior: Estado, dados: FormData) => {
    const resultado = await action(anterior, dados);
    if (resultado?.ok) {
      setAberto(false);
      setAviso(resultado.ok);
    }
    return resultado;
  }, undefined);

  const semEstoque = quantidade === 0;
  const ultimaVenda = semEstoque && venda ? venda : null;
  const precoExibido = ultimaVenda?.bruto_centavos ?? preco;

  return (
    <section className={cartao} aria-labelledby="venda-enjoei-titulo">
      <h2 id="venda-enjoei-titulo" className={subtitulo}>Venda no Enjoei</h2>
      {erroVenda ? (
        <p role="alert" className="mt-2 text-sm text-erro">Não foi possível carregar a venda. Tente novamente.</p>
      ) : (
        <p className={`mt-2 ${textoSuave}`}>
          {ultimaVenda
            ? `Venda registrada em ${dataVenda.format(new Date(ultimaVenda.vendido_em))}.${pausaAutomatica ? " O Pilar vai processar a pausa." : ""}`
            : "Registre a venda para dar baixa em uma unidade do estoque."}
        </p>
      )}
      <dl className="mt-5 space-y-2.5 border-t border-borda pt-4 text-sm">
        <div className="flex justify-between gap-2">
          <dt className="text-suave">{ultimaVenda ? "Preço da venda" : "Preço anunciado"}</dt>
          <dd className="font-bold">{precoExibido === null ? "Sem preço" : reais(precoExibido)}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="text-suave">Estoque atual</dt>
          <dd className="font-bold">{unidades(quantidade)}</dd>
        </div>
      </dl>
      <button
        type="button"
        disabled={semEstoque}
        className={`mt-6 w-full ${semEstoque ? `${botaoTexto} bg-nevoa text-suave` : botao}`}
        onClick={(evento) => {
          evento.currentTarget.focus();
          setAberto(true);
        }}
      >
        {!semEstoque && <Tag size={17} aria-hidden="true" />}
        {semEstoque ? "Sem estoque" : "Vendi no Enjoei"}
      </button>

      {aberto && (
        <Dialogo titulo="Registrar venda" icone={<Tag size={22} />} ocupado={enviando} fechar={() => setAberto(false)}>
          <form action={enviar} onSubmit={enviarSemLimpar(enviar)} className="mt-5">
            <div className="flex items-center gap-3 border-b border-borda pb-5">
              <MiniaturaPeca foto={foto} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold">{titulo}</p>
                <p className="mt-0.5 text-xs text-suave">{[sku, "Enjoei"].filter(Boolean).join(" · ")}</p>
              </div>
              <span className="shrink-0 text-xs font-semibold">1 unidade</span>
            </div>
            <label className="campo-contornado mt-7">
              <span>Preço de venda</span>
              <input
                data-foco-inicial
                name="preco"
                inputMode="decimal"
                placeholder="R$ 0,00"
                defaultValue={preco === null ? undefined : `R$ ${centavosParaCampo(preco)}`}
              />
            </label>
            {quantidade === 1 && (
              <div className="mt-5 flex items-start gap-3 rounded-lg bg-nevoa p-3.5 text-sm text-destaque">
                <Info size={19} className="shrink-0" aria-hidden="true" />
                <p><strong>Esta é a última unidade.</strong><br />Confira os anúncios vinculados depois da venda.</p>
              </div>
            )}
            {estado?.erro && <p role="alert" className="mt-3 text-sm text-erro">{estado.erro}</p>}
            <div className="mt-7 flex flex-wrap justify-end gap-3">
              <button type="button" disabled={enviando} className={botaoTexto} onClick={() => setAberto(false)}>
                Cancelar
              </button>
              <button type="submit" disabled={enviando || semEstoque} className={botao}>
                <Check size={18} aria-hidden="true" />
                {enviando ? "Registrando..." : "Confirmar venda"}
              </button>
            </div>
          </form>
        </Dialogo>
      )}
      {aviso && <AvisoFlutuante mensagem={aviso} fechar={() => setAviso(undefined)} />}
    </section>
  );
}
