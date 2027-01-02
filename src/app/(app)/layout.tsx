import { ChevronDown, LogOut } from "lucide-react";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { EscolherTema } from "@/components/escolher-tema";
import { COOKIE_TEMA, lerTema } from "@/lib/tema";
import { Marca } from "@/components/marca";
import { Menu } from "@/components/menu";
import { MenuDoTopo } from "@/components/menu-do-topo";
import { NomeDaLoja } from "@/components/nome-da-loja";
import { Notificacoes } from "@/components/notificacoes";
import { buscarAvisosDeVenda } from "@/lib/avisos-venda";
import { identificacao, nomeDaLoja } from "@/lib/loja";
import { buscarPausasPendentes } from "@/lib/pausas";
import { createClient } from "@/lib/supabase/server";
import { confirmarAvisoDeVenda, confirmarPausa, salvarNomeDaLoja, tentarPausa } from "./actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const [vendas, pausas] = await Promise.all([buscarAvisosDeVenda(supabase), buscarPausasPendentes(supabase)]);

  const { nome, iniciais } = identificacao(user);
  const tema = lerTema((await cookies()).get(COOKIE_TEMA)?.value);

  return (
    <div className="min-h-dvh">
      <header className="relative z-20 border-b border-borda bg-superficie">
        <div className="largura-app flex h-[63px] items-center gap-6 md:h-[79px] md:gap-8">
          <Link href="/painel" aria-label="Pilar" className="inline-flex text-destaque md:h-8 md:items-center md:border-r md:border-borda md:pr-5">
            <Marca />
          </Link>
          <Menu />
          <div className="ml-auto flex h-full items-center gap-3 md:gap-5">
            <Notificacoes
              vendas={vendas}
              pausas={pausas}
              confirmarVenda={confirmarAvisoDeVenda}
              confirmarPausa={confirmarPausa}
              tentarPausa={tentarPausa}
            />
            <span aria-hidden="true" className="hidden h-8 border-l border-borda md:block" />
            <MenuDoTopo className="relative">
              <summary className="flex min-h-11 max-w-56 items-center gap-2.5 text-sm font-bold" aria-label="Minha conta">
                <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-nevoa text-xs text-destaque">
                  {iniciais}
                </span>
                <span className="hidden truncate md:inline">{nome}</span>
                <ChevronDown className="hidden size-4 shrink-0 md:block" aria-hidden="true" />
              </summary>
              <div className="absolute top-full right-0 w-64 rounded-lg border border-borda bg-superficie p-1 shadow-sm">
                <NomeDaLoja nome={nomeDaLoja(user)} salvar={salvarNomeDaLoja} />
                <EscolherTema temaAtual={tema} />
                <form action="/auth/sair" method="post" className="mt-1 border-t border-borda pt-1">
                  <button className="flex min-h-11 w-full items-center gap-2 rounded-md px-3 text-sm text-suave hover:bg-nevoa">
                    <LogOut size={16} aria-hidden="true" />
                    Sair
                  </button>
                </form>
              </div>
            </MenuDoTopo>
          </div>
        </div>
      </header>
      <main className="largura-app pt-5 pb-[calc(96px+env(safe-area-inset-bottom))] md:pt-[38px] md:pb-10">
        {children}
      </main>
    </div>
  );
}
