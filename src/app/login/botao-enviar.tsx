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
    <button type="submit" disabled={pending} className={`${botao} mt-4 w-full`}>
      {pending ? "Enviando..." : rotulo}
    </button>
  );
}
