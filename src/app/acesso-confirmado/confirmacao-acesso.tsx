"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { botaoSecundario, titulo } from "@/components/estilos";
import { avisarConfirmacao } from "@/lib/aba-login";

export function ConfirmacaoAcesso() {
  const router = useRouter();
  const [podeFechar, setPodeFechar] = useState(false);

  useEffect(() => {
    let naTela = true;
    avisarConfirmacao().then((respondeu) => {
      if (!naTela) return;
      if (respondeu) setPodeFechar(true);
      else router.replace("/painel");
    });
    return () => {
      naTela = false;
    };
  }, [router]);

  return (
    <>
      <div role="status">
        <h1 className={titulo}>{podeFechar ? "Você entrou no Pilar" : "Entrando no Pilar…"}</h1>
        {podeFechar && (
          <p className="mt-3 leading-relaxed text-suave">
            Sua conta já está aberta na aba em que você pediu o link. Pode fechar esta.
          </p>
        )}
      </div>
      <Link href="/painel" className={`${botaoSecundario} w-full`}>
        Abrir o painel aqui
      </Link>
    </>
  );
}
