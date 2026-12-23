import Link from "next/link";
import { redirect } from "next/navigation";
import { ContaMenu } from "@/components/conta-menu";
import { Marca } from "@/components/marca";
import { Menu, MenuInferior } from "@/components/menu";
import { createClient } from "@/lib/supabase/server";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  return (
    <div className="min-h-dvh bg-fundo">
      <header className="sticky top-0 z-30 border-b border-borda bg-superficie">
        <div className="mx-auto flex max-w-[1280px] items-center gap-4 px-4 sm:px-8">
          <Link href="/painel" className="mr-2 py-3">
            <Marca />
          </Link>
          <Menu />
          <div className="ml-auto py-2">
            <ContaMenu email={user.email ?? ""} />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1280px] px-4 py-6 pb-24 sm:px-8 sm:py-8 md:pb-10">{children}</main>
      <MenuInferior />
    </div>
  );
}
