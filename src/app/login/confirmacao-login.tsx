"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { botaoSecundario } from "@/components/estilos";
import { aguardarConfirmacao } from "@/lib/aba-login";
import { mensagemLinkEnviado } from "@/lib/login";
import type { EstadoCodigo } from "./actions";
import { BotaoEnviarLink } from "./botao-enviar";
import { FormCodigo } from "./form-codigo";

export function ConfirmacaoLogin({
  email,
  enviadoEm,
  segundosIniciais,
  comCodigo = false,
  entrar,
  reenviar,
  usarOutroEmail,
}: {
  email: string;
  enviadoEm: number;
  segundosIniciais: number;
  comCodigo?: boolean;
  entrar: (estado: EstadoCodigo, formData: FormData) => Promise<EstadoCodigo>;
  reenviar: (formData: FormData) => Promise<void>;
  usarOutroEmail: () => Promise<void>;
}) {
  const router = useRouter();
  const [restante, setRestante] = useState(segundosIniciais);

  useEffect(() => aguardarConfirmacao(() => router.replace("/painel")), [router]);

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
    <div className="mt-4 flex flex-col gap-3">
      <p role="status" className="mb-5 break-words text-suave">
        {mensagemLinkEnviado(email, comCodigo)}
      </p>
      {comCodigo ? (
        // A chave descarta o código e o erro antigos quando sai um e-mail novo.
        <FormCodigo key={enviadoEm} entrar={entrar} email={email} enviadoEm={enviadoEm} />
      ) : null}
      <form action={reenviar} className="flex flex-col gap-3">
        <input type="hidden" name="email" value={email} />
        {podeReenviar ? (
          <BotaoEnviarLink rotulo="Reenviar link" estilo={botaoSecundario} />
        ) : (
          <button type="submit" disabled className={`${botaoSecundario} w-full`}>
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
