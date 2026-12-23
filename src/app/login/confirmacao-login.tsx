"use client";

import { useEffect, useState } from "react";
import { botao, botaoSecundario } from "@/components/estilos";
import { mensagemLinkEnviado } from "@/lib/login";
import { BotaoEnviarLink } from "./botao-enviar";

export function ConfirmacaoLogin({
  email,
  segundosIniciais,
  reenviar,
  usarOutroEmail,
}: {
  email: string;
  segundosIniciais: number;
  reenviar: (formData: FormData) => Promise<void>;
  usarOutroEmail: () => Promise<void>;
}) {
  const [restante, setRestante] = useState(segundosIniciais);

  useEffect(() => {
    setRestante(segundosIniciais);
  }, [segundosIniciais]);

  useEffect(() => {
    if (restante <= 0) return;
    const id = window.setInterval(() => {
      setRestante((atual) => Math.max(0, atual - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [restante]);

  const podeReenviar = restante <= 0;

  return (
    <div className="mt-8 flex flex-col gap-3">
      <p className="rounded-md bg-emerald-50 p-4 text-sm text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100">
        {mensagemLinkEnviado(email)}
      </p>
      <form action={reenviar} className="flex flex-col gap-3">
        <input type="hidden" name="email" value={email} />
        {podeReenviar ? (
          <BotaoEnviarLink rotulo="Reenviar link" />
        ) : (
          <button type="submit" disabled className={`${botao} disabled:opacity-60`}>
            Reenviar link em {restante} s
          </button>
        )}
      </form>
      <form action={usarOutroEmail}>
        <button type="submit" className={`${botaoSecundario} w-full`}>
          Usar outro e-mail
        </button>
      </form>
    </div>
  );
}
