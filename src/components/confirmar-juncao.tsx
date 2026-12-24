"use client";

import { Combine } from "lucide-react";
import Link from "next/link";
import { useActionState } from "react";
import type { Estado } from "@/app/(app)/pecas/actions";
import { botao, botaoTexto, linkAcao, textoSuave } from "./estilos";

export function ConfirmarJuncao({
  action,
  estoqueMaximo,
  confirmarEstoque,
  enjoeiDescartado,
  voltar,
}: {
  action: (estado: Estado, formData: FormData) => Promise<Estado>;
  estoqueMaximo: number;
  confirmarEstoque: boolean;
  enjoeiDescartado: { url: string | null } | null;
  voltar: string;
}) {
  const [estado, enviar, enviando] = useActionState(action, undefined);

  return (
    <form action={enviar} className="mt-6 grid gap-6 border-t border-borda pt-6">
      {confirmarEstoque && (
        <div>
          <p className="text-sm font-bold">A peça que sai do catálogo já foi vendida ou está sem estoque.</p>
          <p className={`mt-1 ${textoSuave}`}>
            Conte o que você ainda tem em mãos. Se vendeu a última, informe 0 e pause os anúncios que continuam ativos.
          </p>
          <label className="campo-contornado mt-5 max-w-72">
            <span>Unidades que você ainda tem</span>
            <input name="estoque" type="number" min={0} max={estoqueMaximo} step={1} required placeholder={`De 0 a ${estoqueMaximo}`} />
          </label>
        </div>
      )}

      {enjoeiDescartado && (
        <div>
          <p className="text-sm font-bold">As duas peças têm link do Enjoei, e só um fica no Pilar.</p>
          <p className={`mt-1 ${textoSuave}`}>
            Exclua o outro anúncio no Enjoei para ninguém comprar a mesma peça por ele.
          </p>
          {enjoeiDescartado.url && (
            <a href={enjoeiDescartado.url} target="_blank" rel="noreferrer" className={`${linkAcao} mt-2 min-h-11 break-all`}>
              Abrir o anúncio que sai
            </a>
          )}
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" name="enjoei-encerrado" value="sim" required className="size-5 shrink-0 accent-primaria" />
            Já tirei esse anúncio do Enjoei
          </label>
        </div>
      )}

      {estado?.erro && <p role="alert" className="text-sm text-erro">{estado.erro}</p>}
      <div className="flex flex-wrap items-center justify-end gap-3">
        <p className="mr-auto text-sm text-suave">Não dá para desfazer.</p>
        <Link href={voltar} className={botaoTexto}>Escolher outra</Link>
        <button type="submit" disabled={enviando} className={botao}>
          <Combine size={18} aria-hidden="true" />
          {enviando ? "Juntando..." : "Juntar peças"}
        </button>
      </div>
    </form>
  );
}
