"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { COOKIE_TEMA, type Tema } from "@/lib/tema";

const UM_ANO_S = 60 * 60 * 24 * 365;

const OPCOES = [
  { tema: "sistema", rotulo: "Sistema", Icone: Monitor },
  { tema: "claro", rotulo: "Claro", Icone: Sun },
  { tema: "escuro", rotulo: "Escuro", Icone: Moon },
] as const;

function aplicarTema(tema: Tema) {
  document.documentElement.dataset.tema = tema;
  document.cookie = `${COOKIE_TEMA}=${tema}; path=/; max-age=${UM_ANO_S}; samesite=lax`;
}

export function EscolherTema({ temaAtual }: { temaAtual: Tema }) {
  return (
    <fieldset className="px-2 pb-2">
      <legend className="py-2 text-xs font-bold text-suave">Tema</legend>
      <div className="grid grid-cols-3 rounded-lg bg-nevoa p-1">
        {OPCOES.map(({ tema, rotulo, Icone }) => (
          <label
            key={tema}
            className="relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-md border border-transparent text-xs text-suave hover:text-destaque has-checked:border-destaque has-checked:bg-superficie has-checked:font-bold has-checked:text-destaque"
          >
            <input
              type="radio"
              name="tema"
              value={tema}
              defaultChecked={tema === temaAtual}
              onChange={() => aplicarTema(tema)}
              className="absolute inset-0 cursor-pointer appearance-none rounded-md"
            />
            <Icone size={16} aria-hidden="true" />
            {rotulo}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
