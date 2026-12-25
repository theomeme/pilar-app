"use client";

import { Check, X } from "lucide-react";

export function AvisoFlutuante({ mensagem, fechar }: { mensagem: string; fechar: () => void }) {
  return (
    <div className="fixed inset-x-4 bottom-24 z-30 mx-auto flex min-h-14 max-w-[486px] items-center gap-3 rounded-lg bg-[#18283a] px-4 text-sm font-semibold text-white shadow-sm md:bottom-12">
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-[#9ee2c2] text-[#164937]" aria-hidden="true">
        <Check size={16} />
      </span>
      <p role="status" className="flex-1 py-2">{mensagem}</p>
      <button type="button" onClick={fechar} className="grid min-h-11 min-w-9 place-items-center" aria-label="Dispensar aviso">
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
