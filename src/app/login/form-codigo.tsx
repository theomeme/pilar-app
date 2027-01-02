"use client";

import { useActionState, useState } from "react";
import { botao } from "@/components/estilos";
import type { EstadoCodigo } from "./actions";

/** Sem `email`, também pergunta o endereço: é o caso de quem pediu o acesso em outro aparelho. */
export function FormCodigo({
  entrar,
  email,
  destino,
  enviadoEm = 0,
}: {
  entrar: (estado: EstadoCodigo, formData: FormData) => Promise<EstadoCodigo>;
  email?: string;
  destino?: string;
  enviadoEm?: number;
}) {
  const [estado, enviar, enviando] = useActionState(entrar, undefined);
  // Campos controlados: o React limpa os demais depois da action, e um código errado
  // não pode obrigar a pessoa a digitar tudo de novo.
  const [emailDigitado, setEmailDigitado] = useState("");
  const [codigo, setCodigo] = useState("");

  return (
    <form action={enviar} className="flex flex-col gap-5">
      {destino && <input type="hidden" name="voltar" value={destino} />}
      {email ? (
        <input type="hidden" name="email" value={email} />
      ) : (
        <label className="campo-contornado">
          <span>E-mail</span>
          <input
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="voce@exemplo.com"
            value={emailDigitado}
            onChange={(e) => setEmailDigitado(e.target.value)}
          />
        </label>
      )}
      <input type="hidden" name="enviado_em" value={enviadoEm} />
      <label className="campo-contornado">
        <span>Código</span>
        <input
          name="codigo"
          required
          inputMode="numeric"
          autoComplete="one-time-code"
          value={codigo}
          onChange={(e) => setCodigo(e.target.value)}
          aria-invalid={estado?.erro ? true : undefined}
          aria-describedby={estado?.erro ? "codigo-erro codigo-ajuda" : "codigo-ajuda"}
          className="text-lg! font-bold tracking-widest"
        />
      </label>
      {estado?.erro && (
        <p id="codigo-erro" role="alert" className="text-sm text-erro">{estado.erro}</p>
      )}
      <p id="codigo-ajuda" className="text-sm leading-relaxed text-suave">
        O código funciona em qualquer navegador ou aparelho.
      </p>
      <button type="submit" disabled={enviando} className={`${botao} w-full`}>
        {enviando ? "Entrando..." : "Entrar"}
      </button>
    </form>
  );
}
