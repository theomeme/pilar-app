"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { useFormStatus } from "react-dom";
import { Dialogo } from "./dialogo";
import { botaoPerigo, botaoTexto } from "./estilos";

function ConfirmarExclusao() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={botaoPerigo}>
      {pending ? "Excluindo..." : "Excluir"}
    </button>
  );
}

export function ExcluirPeca({
  action,
  titulo,
}: {
  action: (formData: FormData) => void | Promise<void>;
  titulo: string;
}) {
  const [aberto, setAberto] = useState(false);

  return (
    <>
      <button
        type="button"
        className="inline-flex min-h-11 shrink-0 items-center gap-2 text-sm font-bold text-erro hover:underline"
        onClick={(evento) => {
          evento.currentTarget.focus();
          setAberto(true);
        }}
      >
        <Trash2 size={17} aria-hidden="true" />
        Excluir peça
      </button>
      {aberto && (
        <Dialogo
          titulo={`Excluir ${titulo}?`}
          descricao="Esta exclusão não tem volta. A peça some do catálogo e não dá para recuperá-la."
          fechar={() => setAberto(false)}
        >
          <form action={action} className="mt-5 flex flex-wrap justify-end gap-3">
            <button data-foco-inicial type="button" className={botaoTexto} onClick={() => setAberto(false)}>
              Cancelar
            </button>
            <ConfirmarExclusao />
          </form>
        </Dialogo>
      )}
    </>
  );
}
