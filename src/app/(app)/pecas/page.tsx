import Link from "next/link";
import { ImportarAnuncios } from "@/components/importar-anuncios";
import { IconeMais } from "@/components/icones";
import { PecasTabela, type PecaLista } from "@/components/pecas-tabela";
import { botao, cartao, textoSuave, titulo } from "@/components/estilos";
import { contaPrecisaReconectar } from "@/lib/mercado-livre/conta";
import { createClient } from "@/lib/supabase/server";
import { importarAnuncios } from "../painel/actions";

export const metadata = { title: "Peças · Pilar" };

export default async function PecasPage() {
  const supabase = await createClient();
  const [{ data: pecas }, { data: conta }] = await Promise.all([
    supabase
      .from("produtos")
      .select(
        "id, titulo, sku, quantidade, custo_centavos, anuncios(canal, status, preco_centavos, atualizado_em)",
      )
      .order("criado_em", { ascending: false }),
    supabase
      .from("contas_canal")
      .select("id, apelido, access_token_cifrado, refresh_token_cifrado")
      .eq("canal", "mercado_livre")
      .maybeSingle(),
  ]);

  const conectada = Boolean(conta) && !contaPrecisaReconectar(conta!);
  const lista = (pecas ?? []) as PecaLista[];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className={titulo}>Peças</h1>
        <div className="flex flex-wrap items-center gap-2">
          {conectada && (
            <div className="hidden sm:block">
              <ImportarAnuncios action={importarAnuncios} apelido={conta?.apelido} variante="secundario" />
            </div>
          )}
          <Link href="/pecas/nova" className={botao}>
            <IconeMais className="size-4" />
            Nova peça
          </Link>
        </div>
      </div>

      {!lista.length ? (
        <div className={`mt-6 ${cartao}`}>
          <p>Nenhuma peça cadastrada ainda.</p>
          <p className={textoSuave}>
            Cadastre cada peça uma vez. Depois ligamos ela aos anúncios no Mercado Livre, Amazon e
            Enjoei.
          </p>
        </div>
      ) : (
        <div className="mt-6">
          <PecasTabela pecas={lista} />
        </div>
      )}
    </>
  );
}
