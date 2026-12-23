import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { reais } from "@/lib/dinheiro";
import { botao, cartao, selo, textoSuave, titulo } from "@/components/estilos";

export const metadata = { title: "Peças · Pilar" };

export default async function PecasPage() {
  const supabase = await createClient();
  const { data: pecas } = await supabase
    .from("produtos")
    .select("id, titulo, sku, quantidade, custo_centavos, anuncios(canal, status)")
    .order("criado_em", { ascending: false });

  return (
    <>
      <div className="flex items-center justify-between gap-4">
        <h1 className={titulo}>Peças</h1>
        <Link href="/pecas/nova" className={botao}>
          Nova peça
        </Link>
      </div>

      {!pecas?.length ? (
        <div className={`mt-6 ${cartao}`}>
          <p>Nenhuma peça cadastrada ainda.</p>
          <p className={textoSuave}>
            Cadastre cada peça uma vez. Depois ligamos ela aos anúncios no Mercado Livre, Amazon e
            Enjoei.
          </p>
        </div>
      ) : (
        <ul className="mt-6 divide-y divide-borda overflow-hidden rounded-2xl border border-borda bg-superficie">
          {pecas.map((p) => (
            <li key={p.id}>
              <Link
                href={`/pecas/${p.id}`}
                className="flex items-center gap-4 p-4 hover:bg-nevoa focus-visible:-outline-offset-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{p.titulo}</p>
                  <p className={textoSuave}>
                    {p.sku ? `${p.sku} · ` : ""}custo {reais(p.custo_centavos)}
                    {p.anuncios?.some((a) => a.canal === "enjoei") ? " · Enjoei" : ""}
                  </p>
                </div>
                <span className={p.quantidade > 0 ? selo.sucesso : selo.neutro}>
                  {p.quantidade > 0 ? `${p.quantidade} em estoque` : "Vendida"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
