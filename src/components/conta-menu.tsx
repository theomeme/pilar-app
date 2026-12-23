"use client";

import { useEffect, useId, useRef, useState } from "react";

export function ContaMenu({ email }: { email: string }) {
  const [aberto, setAberto] = useState(false);
  const menuId = useId();
  const raizRef = useRef<HTMLDivElement>(null);
  const iniciais = (email.trim().slice(0, 2) || "EU").toUpperCase();

  useEffect(() => {
    if (!aberto) return;
    function fechar(evento: MouseEvent) {
      if (!raizRef.current?.contains(evento.target as Node)) setAberto(false);
    }
    function tecla(evento: KeyboardEvent) {
      if (evento.key === "Escape") setAberto(false);
    }
    document.addEventListener("mousedown", fechar);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("mousedown", fechar);
      document.removeEventListener("keydown", tecla);
    };
  }, [aberto]);

  return (
    <div ref={raizRef} className="relative">
      <button
        type="button"
        aria-expanded={aberto}
        aria-controls={menuId}
        aria-label="Conta"
        className="inline-flex min-h-11 items-center gap-2 rounded-full pr-1 pl-1 text-sm font-medium text-tinta hover:bg-nevoa"
        onClick={() => setAberto((atual) => !atual)}
      >
        <span className="inline-flex size-9 items-center justify-center rounded-full bg-[#e8f1f8] text-xs font-semibold text-primaria dark:bg-nevoa">
          {iniciais}
        </span>
        <span className="hidden max-w-40 truncate md:inline">{email || "Conta"}</span>
        <span className="hidden text-suave md:inline" aria-hidden="true">
          ▾
        </span>
      </button>
      {aberto && (
        <div
          id={menuId}
          className="absolute right-0 z-50 mt-2 w-56 rounded-xl border border-borda bg-superficie p-2 shadow-cartao"
        >
          <p className="truncate px-3 py-2 text-sm text-suave">{email}</p>
          <form action="/auth/sair" method="post">
            <button className="flex min-h-11 w-full items-center rounded-lg px-3 text-left text-sm font-medium text-tinta hover:bg-nevoa">
              Sair
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
