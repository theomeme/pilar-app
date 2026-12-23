import Link from "next/link";
import { redirect } from "next/navigation";
import { Marca } from "@/components/marca";
import { Menu } from "@/components/menu";
import { createClient } from "@/lib/supabase/server";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  return (
    <div className="min-h-dvh">
      <nav className="border-b border-borda bg-superficie">
        <div className="mx-auto flex max-w-4xl items-center gap-1 px-4 py-3">
          <Link href="/painel" className="mr-2 sm:mr-6">
            <Marca />
          </Link>
          <Menu />
          <form action="/auth/sair" method="post" className="ml-auto">
            <button className="min-h-11 px-2 text-suave hover:text-tinta">Sair</button>
          </form>
        </div>
      </nav>
      <main className="mx-auto max-w-4xl px-4 py-8 sm:py-12">{children}</main>
    </div>
  );
}
