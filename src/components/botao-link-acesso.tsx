"use client";

import { useFormStatus } from "react-dom";
import { botao } from "./estilos";

export function BotaoLinkAcesso() {
  const { pending } = useFormStatus();

  return (
    <button type="submit" disabled={pending} className={`${botao} w-full`}>
      {pending ? "Enviando..." : "Receber link de acesso"}
    </button>
  );
}
