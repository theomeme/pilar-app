"use client";

import { useActionState } from "react";
import type { EstadoNome } from "@/app/(app)/actions";
import { enviarSemLimpar } from "@/lib/enviar-formulario";
import { TAMANHO_NOME_LOJA } from "@/lib/loja";
import { botaoSecundario, campo } from "./estilos";

export function NomeDaLoja({ nome, salvar }: {
  nome: string;
  salvar: (estado: EstadoNome, formData: FormData) => Promise<EstadoNome>;
}) {
  const [estado, enviar, enviando] = useActionState(salvar, undefined);

  return (
    <form action={enviar} onSubmit={enviarSemLimpar(enviar)} className="mb-1 grid gap-2 border-b border-borda px-2 pb-3">
      <label className="grid">
        <span className="py-2 text-xs font-bold text-suave">Nome da loja</span>
        <input
          name="nome"
          defaultValue={nome}
          maxLength={TAMANHO_NOME_LOJA}
          autoComplete="organization"
          placeholder="Ex.: Brechó Aurora"
          className={campo}
        />
      </label>
      <button type="submit" disabled={enviando} className={botaoSecundario}>
        {enviando ? "Salvando..." : "Salvar nome"}
      </button>
      {estado?.erro && <p role="alert" className="text-sm text-erro">{estado.erro}</p>}
      {estado?.ok && <p role="status" className="text-sm text-sucesso">{estado.ok}</p>}
    </form>
  );
}
