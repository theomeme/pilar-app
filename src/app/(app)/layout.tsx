import { Bell, ChevronDown, LogOut } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Marca } from "@/components/marca";
import { Menu } from "@/components/menu";
import { createClient } from "@/lib/supabase/server";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const nome = typeof user.user_metadata?.name === "string"
    ? user.user_metadata.name.trim()
    : "";
  const conta = nome || user.email?.split("@")[0] || "Minha conta";
  const iniciais = conta.split(/[\s._-]+/).slice(0, 2).map((parte) => parte[0]).join("")
    .toLocaleUpperCase("pt-BR");

  return (
    <div className="min-h-dvh">
      <header className="relative z-20 border-b border-borda bg-superficie">
        <div className="largura-app flex h-[63px] items-center gap-6 md:h-[79px] md:gap-10">
          <Link href="/painel" aria-label="Pilar" className="inline-flex text-destaque">
            <Marca />
          </Link>
          <Menu />
          <div className="ml-auto flex h-full items-center gap-3 md:gap-5">
            <details className="relative">
              <summary className="grid min-h-11 min-w-10 place-items-center text-destaque" aria-label="Notificações">
                <Bell size={21} aria-hidden="true" />
              </summary>
              <p className="absolute top-full right-0 z-10 w-52 rounded-lg border border-borda bg-superficie p-4 text-sm shadow-sm">
                Nenhuma notificação nova.
              </p>
            </details>
            <details className="relative">
              <summary className="flex min-h-11 max-w-56 items-center gap-2.5 text-sm font-bold" aria-label="Minha conta">
                <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-nevoa text-xs text-destaque">
                  {iniciais}
                </span>
                <span className="hidden truncate md:inline">{conta}</span>
                <ChevronDown className="hidden size-4 shrink-0 md:block" aria-hidden="true" />
              </summary>
              <form action="/auth/sair" method="post" className="absolute top-full right-0 w-44 rounded-lg border border-borda bg-superficie p-1 shadow-sm">
                <button className="flex min-h-11 w-full items-center gap-2 rounded-md px-3 text-sm text-suave hover:bg-nevoa">
                  <LogOut size={16} aria-hidden="true" />
                  Sair
                </button>
              </form>
            </details>
          </div>
        </div>
      </header>
      <main className="largura-app pt-5 pb-[calc(96px+env(safe-area-inset-bottom))] md:pt-[38px] md:pb-10">
        {children}
      </main>
    </div>
  );
}
