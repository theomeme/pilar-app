"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import type { Estado } from "@/app/(app)/pecas/actions";
import { botao, campo, cartao, selo, textoSuave } from "./estilos";
import { IconeLink, LogoCanal } from "./icones";

type Valores = {
  titulo?: string;
  sku?: string | null;
  quantidade?: number;
  custo?: string;
  enjoei?: string | null;
};

function CampoQuantidade({ inicial }: { inicial: number }) {
  const [valor, setValor] = useState(inicial);

  return (
    <div className="flex min-h-12 items-center rounded-lg border border-contorno bg-superficie">
      <button
        type="button"
        className="min-h-12 px-3 text-lg text-suave hover:text-tinta"
        aria-label="Diminuir"
        onClick={() => setValor((atual) => Math.max(0, atual - 1))}
      >
        −
      </button>
      <input
        id="quantidade"
        name="quantidade"
        aria-label="Quantidade"
        type="number"
        min={0}
        step={1}
        required
        value={valor}
        onChange={(evento) => setValor(Number(evento.target.value))}
        className="min-h-12 w-full border-0 bg-transparent text-center text-base outline-none"
      />
      <button
        type="button"
        className="min-h-12 px-3 text-lg text-suave hover:text-tinta"
        aria-label="Aumentar"
        onClick={() => setValor((atual) => atual + 1)}
      >
        +
      </button>
    </div>
  );
}

export function PecaForm({
  action,
  valores = {},
  rotulo,
}: {
  action: (estado: Estado, formData: FormData) => Promise<Estado>;
  valores?: Valores;
  rotulo: string;
}) {
  const [estado, enviar, enviando] = useActionState(action, undefined);

  return (
    <form action={enviar} className="flex flex-col gap-5">
      <section className={cartao}>
        <h2 className="text-lg font-semibold">Dados da peça</h2>
        <p className={`mt-1 ${textoSuave}`}>Vincule os anúncios da mesma peça a este cadastro.</p>
        <div className="mt-5 flex flex-col gap-4">
          <label className="relative block">
            <span className="absolute -top-2 left-3 bg-superficie px-1 text-xs font-medium text-suave">
              Título da peça
            </span>
            <input
              name="titulo"
              required
              defaultValue={valores.titulo}
              aria-label="Título da peça"
              className={campo}
            />
          </label>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="relative block">
              <span className="absolute -top-2 left-3 bg-superficie px-1 text-xs font-medium text-suave">
                SKU (opcional)
              </span>
              <input name="sku" defaultValue={valores.sku ?? ""} aria-label="SKU (opcional)" className={campo} />
            </label>
            <div className="relative">
              <label
                htmlFor="quantidade"
                className="absolute -top-2 left-3 z-10 bg-superficie px-1 text-xs font-medium text-suave"
              >
                Quantidade
              </label>
              <CampoQuantidade key={valores.quantidade ?? 1} inicial={valores.quantidade ?? 1} />
            </div>
            <label className="relative block">
              <span className="absolute -top-2 left-3 bg-superficie px-1 text-xs font-medium text-suave">
                Custo unitário
              </span>
              <input
                name="custo"
                inputMode="decimal"
                placeholder="R$ 0,00"
                defaultValue={valores.custo ? `R$ ${valores.custo}` : ""}
                aria-label="Custo unitário"
                className={campo}
              />
            </label>
          </div>
        </div>
      </section>

      <section className={cartao}>
        <div className="flex flex-wrap items-center gap-2">
          <LogoCanal canal="enjoei" />
          <h2 className="text-lg font-semibold">Anúncio no Enjoei</h2>
          <span className={selo.info}>Manual</span>
        </div>
        <label className="relative mt-5 block">
          <span className="absolute -top-2 left-3 z-10 bg-superficie px-1 text-xs font-medium text-suave">
            Link do anúncio (opcional)
          </span>
          <span className="relative block">
            <IconeLink className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-suave" />
            <input
              name="enjoei"
              type="url"
              placeholder="https://www.enjoei.com.br/p/..."
              defaultValue={valores.enjoei ?? ""}
              className={`${campo} pl-9`}
              aria-label="Link do anúncio no Enjoei"
            />
          </span>
        </label>
        <p className={`mt-2 ${textoSuave}`}>Cole o link do anúncio. Registre cada venda do Enjoei no Pilar.</p>
      </section>

      <div className="flex flex-wrap items-center justify-end gap-3">
        <Link href="/pecas" className="px-3 text-sm font-semibold text-primaria hover:underline">
          Cancelar
        </Link>
        <button type="submit" disabled={enviando} className={botao}>
          {rotulo === "Cadastrar peça" ? <span aria-hidden="true">+</span> : <span aria-hidden="true">✓</span>}
          {enviando ? "Salvando..." : rotulo}
        </button>
        {estado?.erro && <p className="w-full text-right text-sm text-erro">{estado.erro}</p>}
        {estado?.ok && <p className="w-full text-right text-sm text-sucesso">{estado.ok}</p>}
      </div>
    </form>
  );
}
