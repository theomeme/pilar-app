"use client";

import { useFormStatus } from "react-dom";
import { botao } from "@/components/estilos";

export function BotaoEnviarLink({
  rotulo = "Receber link de acesso",
  estilo = botao,
}: {
  rotulo?: string;
  estilo?: string;
}) {
  const { pending } = useFormStatus();

  return (
    <button type="submit" disabled={pending} className={`${estilo} w-full`}>
      {pending ? "Enviando..." : rotulo}
    </button>
  );
}
