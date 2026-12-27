"use client";

import { Check, Link2, Minus, Plus } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useId, useRef } from "react";
import type { Estado } from "@/app/(app)/pecas/actions";
import { enviarSemLimpar } from "@/lib/enviar-formulario";
import { botao, botaoTexto, cartao, selo, subtitulo, textoSuave } from "./estilos";
import { IdentidadeCanal } from "./identidade-canal";

type Valores = {
  titulo?: string;
  sku?: string | null;
  quantidade?: number;
  custo?: string;
  enjoei?: string | null;
  precoEnjoei?: string;
};

export function PecaForm({
  action,
  valores = {},
  versao,
  rotulo,
  nova = false,
}: {
  action: (estado: Estado, formData: FormData) => Promise<Estado>;
  valores?: Valores;
  /** O `atualizado_em` da peça. Quando ele muda, os campos voltam a mostrar o que está no banco. */
  versao?: string;
  rotulo: string;
  nova?: boolean;
}) {
  const [estado, enviar, enviando] = useActionState(action, undefined);
  const formulario = useRef<HTMLFormElement>(null);
  const versaoNaTela = useRef(versao);
  const quantidadeRef = useRef<HTMLInputElement>(null);
  const quantidadeId = useId();
  const Icone = nova ? Plus : Check;

  useEffect(() => {
    if (versaoNaTela.current === versao) return;
    versaoNaTela.current = versao;
    formulario.current?.reset();
  }, [versao]);

  function ajustarQuantidade(delta: number) {
    const campo = quantidadeRef.current;
    if (!campo) return;
    if (delta > 0) campo.stepUp();
    else campo.stepDown();
  }

  return (
    <form
      ref={formulario}
      action={enviar}
      onSubmit={enviarSemLimpar(enviar)}
      className={`${cartao} flex min-w-0 flex-col md:p-8`}
    >
      <h2 className={subtitulo}>Dados da peça</h2>
      <p className={`mt-1.5 ${textoSuave}`}>Vincule os anúncios da mesma peça a este cadastro.</p>

      <label className="campo-contornado mt-7">
        <span>Título da peça</span>
        <input name="titulo" required defaultValue={valores.titulo} placeholder="Jaqueta jeans vintage" />
      </label>
      <div className="mt-6 grid min-w-0 gap-x-4 gap-y-5 sm:grid-cols-[1.1fr_.82fr_1fr]">
        <label className="campo-contornado">
          <span>SKU (opcional)</span>
          <input name="sku" defaultValue={valores.sku ?? ""} placeholder="JAQ-042" />
        </label>
        <div className="campo-contornado">
          <span><label htmlFor={quantidadeId}>Quantidade</label></span>
          <div className="flex items-center px-1">
            <button type="button" onClick={() => ajustarQuantidade(-1)} aria-label="Diminuir quantidade" className="grid size-10 shrink-0 place-items-center rounded-md text-destaque hover:bg-nevoa">
              <Minus size={17} aria-hidden="true" />
            </button>
            <input
              id={quantidadeId}
              ref={quantidadeRef}
              key={valores.quantidade ?? 1}
              name="quantidade"
              type="number"
              min={0}
              step={1}
              required
              defaultValue={valores.quantidade ?? 1}
              className="flex-1 px-0! text-center font-bold"
            />
            <button type="button" onClick={() => ajustarQuantidade(1)} aria-label="Aumentar quantidade" className="grid size-10 shrink-0 place-items-center rounded-md text-destaque hover:bg-nevoa">
              <Plus size={17} aria-hidden="true" />
            </button>
          </div>
        </div>
        <label className="campo-contornado">
          <span>Custo unitário</span>
          <input name="custo" inputMode="decimal" placeholder="R$ 0,00" defaultValue={valores.custo} />
        </label>
      </div>

      <div className="mt-8 border-t border-borda pt-7">
        <div className="flex flex-wrap items-center gap-3">
          <IdentidadeCanal canal="enjoei" />
          <h2 className={subtitulo}>Anúncio no Enjoei</h2>
          <span className={selo.manual}>Manual</span>
        </div>
        <div className="mt-7 grid min-w-0 gap-x-4 gap-y-5 sm:grid-cols-[1.94fr_minmax(180px,1fr)]">
          <label className="campo-contornado">
            <span>Link do anúncio (opcional)</span>
            <span className="flex items-center">
              <Link2 size={18} className="ml-3 shrink-0 text-suave" aria-hidden="true" />
              <input name="enjoei" type="url" placeholder="https://www.enjoei.com.br/p/..." defaultValue={valores.enjoei ?? ""} />
            </span>
          </label>
          <label className="campo-contornado">
            <span>Preço no Enjoei (opcional)</span>
            <input name="preco_enjoei" inputMode="decimal" placeholder="R$ 0,00" defaultValue={valores.precoEnjoei} />
          </label>
        </div>
        <p className={`mt-4 ${textoSuave}`}>Copie o link e o preço do anúncio. Registre cada venda do Enjoei no Pilar.</p>
      </div>

      <div className="mt-10 flex flex-wrap items-center justify-end gap-3 border-t border-borda pt-6">
        {estado?.erro && <p role="alert" className="mr-auto text-sm text-erro">{estado.erro}</p>}
        {estado?.ok && <p role="status" className="mr-auto text-sm text-sucesso">{estado.ok}</p>}
        <Link href="/pecas" className={botaoTexto}>Cancelar</Link>
        <button type="submit" disabled={enviando} className={botao}>
          <Icone size={18} aria-hidden="true" />
          {enviando ? "Salvando..." : rotulo}
        </button>
      </div>
    </form>
  );
}
