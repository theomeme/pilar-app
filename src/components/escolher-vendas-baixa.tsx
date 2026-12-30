"use client";

import { Check, Tag } from "lucide-react";
import { useActionState, useState } from "react";
import type { EstadoCanal } from "@/app/(app)/painel/actions";
import { textoDaPrimeiraOpcao, type PontoDePartida } from "@/lib/escolha-vendas";
import { Dialogo } from "./dialogo";
import { botao, botaoSecundario, botaoTexto } from "./estilos";

export function EscolherVendasBaixa({ ligar, ponto, temAnuncios, descritoPor }: {
  ligar: (desdeAgora: boolean) => Promise<EstadoCanal>;
  ponto: PontoDePartida;
  temAnuncios: boolean;
  descritoPor?: string;
}) {
  const [aberto, setAberto] = useState(false);
  const [escolha, setEscolha] = useState<"retomar" | "agora" | null>(null);
  const [estado, enviar, enviando] = useActionState(async () => {
    if (temAnuncios && escolha === null) return { erro: "Escolha quais vendas descontar." };
    const resultado = await ligar(temAnuncios ? escolha === "agora" : false);
    if (resultado?.ok) {
      setAberto(false);
      setEscolha(null);
    }
    return resultado;
  }, undefined);
  const primeira = textoDaPrimeiraOpcao(ponto);

  if (!temAnuncios) {
    return (
      <form action={enviar}>
        <button type="submit" disabled={enviando} aria-describedby={descritoPor} className={botaoSecundario}>
          {enviando ? "Salvando..." : "Ligar"}
        </button>
        {estado?.erro && <p role="alert" className="mt-2 text-sm text-erro">{estado.erro}</p>}
      </form>
    );
  }

  return (
    <>
      <button type="button" aria-describedby={descritoPor} className={botaoSecundario} onClick={(evento) => {
        evento.currentTarget.focus();
        setEscolha(null);
        setAberto(true);
      }}>
        Ligar
      </button>
      {aberto && (
        <Dialogo
          titulo="Quais vendas descontar do estoque?"
          icone={<Tag size={22} />}
          ocupado={enviando}
          fechar={() => setAberto(false)}
        >
          <form action={enviar} className="mt-5">
            <fieldset className="space-y-3">
              <legend className="sr-only">Quais vendas descontar do estoque?</legend>
              <label className="flex cursor-pointer gap-3 rounded-lg border border-contorno p-3.5 has-checked:border-destaque has-checked:bg-nevoa">
                <input
                  type="radio"
                  name="vendas"
                  className="mt-1"
                  checked={escolha === "retomar"}
                  onChange={() => setEscolha("retomar")}
                />
                <span>
                  <span className="block text-sm font-bold">{primeira.titulo}</span>
                  <span className="mt-1 block text-sm text-suave">{primeira.explicacao}</span>
                </span>
              </label>
              <label className="flex cursor-pointer gap-3 rounded-lg border border-contorno p-3.5 has-checked:border-destaque has-checked:bg-nevoa">
                <input
                  type="radio"
                  name="vendas"
                  className="mt-1"
                  checked={escolha === "agora"}
                  onChange={() => setEscolha("agora")}
                />
                <span>
                  <span className="block text-sm font-bold">Só a partir de agora</span>
                  <span className="mt-1 block text-sm text-suave">Escolha se o estoque no Pilar já está certo.</span>
                </span>
              </label>
            </fieldset>
            {estado?.erro && <p role="alert" className="mt-3 text-sm text-erro">{estado.erro}</p>}
            <div className="mt-5 flex flex-wrap justify-end gap-3">
              <button data-foco-inicial type="button" disabled={enviando} className={botaoTexto} onClick={() => setAberto(false)}>
                Cancelar
              </button>
              <button type="submit" disabled={enviando || escolha === null} className={botao}>
                <Check size={18} aria-hidden="true" />
                {enviando ? "Ligando..." : "Ligar baixa automática"}
              </button>
            </div>
          </form>
        </Dialogo>
      )}
    </>
  );
}
