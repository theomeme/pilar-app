"use client";

import { useFormStatus } from "react-dom";
import { botao } from "@/components/estilos";

export function BotaoEnviarLink({
  rotulo = "Receber link de acesso",
}: {
  rotulo?: string;
}) {
  const { pending } = useFormStatus();

  return (
    <button type="submit" disabled={pending} className={`${botao} disabled:opacity-60`}>
      {pending ? "Enviando..." : rotulo}
    </button>
  );
}
