"use client";

import { Download, Info } from "lucide-react";
import { useActionState, useState } from "react";
import type { EstadoCanal } from "@/app/(app)/painel/actions";
import { AvisoFlutuante } from "./aviso-flutuante";
import { Dialogo } from "./dialogo";
import { botao, botaoSecundario, botaoTexto, selo } from "./estilos";
import { IdentidadeCanal } from "./identidade-canal";

export function ImportarAnuncios({
  action,
  apelido,
  secundario = false,
  iniciarAberto = false,
}: {
  action: () => Promise<EstadoCanal>;
  apelido?: string | null;
  secundario?: boolean;
  iniciarAberto?: boolean;
}) {
  const [aberto, setAberto] = useState(iniciarAberto);
  const [aviso, setAviso] = useState<string>();
  const [estado, enviar, enviando] = useActionState(async () => {
    const resultado = await action();
    if (resultado?.ok) {
      setAberto(false);
      setAviso(resultado.ok);
    }
    return resultado;
  }, undefined);

  return (
    <>
      <button type="button" className={secundario ? botaoSecundario : botao} onClick={(evento) => {
        evento.currentTarget.focus();
        setAberto(true);
      }}>
        <Download size={17} aria-hidden="true" />
        Importar anúncios
      </button>
      {aberto && (
        <Dialogo titulo="Importar anúncios" icone={<Download size={22} />} largura="max-w-[592px]" ocupado={enviando} fechar={() => setAberto(false)}>
          <form action={enviar} className="mt-5 space-y-6">
            <div className="flex flex-wrap items-center gap-3 rounded-lg bg-fundo p-4">
              <IdentidadeCanal canal="mercado_livre" tamanho={42} />
              <div className="min-w-0 flex-1">
                <p className="font-bold">Mercado Livre</p>
                {apelido && <p className="truncate text-xs text-suave">{apelido}</p>}
              </div>
              <span className={selo.sucesso}>Conectado</span>
            </div>
            <p className="text-sm leading-relaxed">
              Os anúncios desta conta vão para o catálogo.<br />
              O Pilar vai atualizar as peças já vinculadas.
            </p>
            <div className="flex items-start gap-3 rounded-lg bg-nevoa p-4 text-sm text-destaque">
              <Info className="size-5 shrink-0" aria-hidden="true" />
              <p><strong>O Pilar não importa o custo unitário.</strong><br />Informe o custo na ficha de cada peça.</p>
            </div>
            {estado?.erro && <p role="alert" className="text-sm text-erro">{estado.erro}</p>}
            <div className="flex flex-wrap justify-end gap-3 border-t border-borda pt-5">
              <button data-foco-inicial type="button" disabled={enviando} className={botaoTexto} onClick={() => setAberto(false)}>
                Cancelar
              </button>
              <button type="submit" disabled={enviando} className={botao}>
                <Download size={17} aria-hidden="true" />
                {enviando ? "Importando..." : "Importar anúncios"}
              </button>
            </div>
          </form>
        </Dialogo>
      )}
      {aviso && <AvisoFlutuante mensagem={aviso} fechar={() => setAviso(undefined)} />}
    </>
  );
}
