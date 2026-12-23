import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { reais } from "@/lib/dinheiro";
import { textoPecasEmEstoque, textoPecasSemPreco } from "@/lib/estoque";
import { contaPrecisaReconectar } from "@/lib/mercado-livre/conta";
import { mensagemMl } from "@/lib/mercado-livre/mensagens";
import { DesconectarMercadoLivre } from "@/components/desconectar-mercado-livre";
import { ImportarAnuncios } from "@/components/importar-anuncios";
import { botao, cartao, textoSuave } from "@/components/estilos";
import { desconectarMercadoLivre, importarAnuncios } from "./actions";

export const metadata = { title: "Painel · Pilar" };

export default async function PainelPage({
  searchParams,
}: {
  searchParams: Promise<{ ml?: string }>;
}) {
  const { ml } = await searchParams;
  const aviso = mensagemMl(ml);

  const supabase = await createClient();
  const [{ data: estoque }, { data: conta }] = await Promise.all([
    supabase.from("valor_estoque").select("pecas, valor_centavos, pecas_sem_preco").maybeSingle(),
    supabase
      .from("contas_canal")
      .select("id, apelido, access_token_cifrado, refresh_token_cifrado")
      .eq("canal", "mercado_livre")
      .maybeSingle(),
  ]);

  const reconectar = conta ? contaPrecisaReconectar(conta) : false;
  const conectada = Boolean(conta) && !reconectar;
  const pecasSemPreco = estoque?.pecas_sem_preco ?? 0;

  return (
    <>
      <h1 className="text-2xl font-semibold">Painel</h1>
      {aviso && (
        <p className="mt-4 rounded-md bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100">
          {aviso}
        </p>
      )}
      <section className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className={cartao}>
          <p className={textoSuave}>Valor do estoque (preço de venda)</p>
          <p className="mt-1 text-2xl font-semibold">{reais(estoque?.valor_centavos ?? 0)}</p>
          <p className={textoSuave}>{textoPecasEmEstoque(estoque?.pecas ?? 0)}</p>
          {pecasSemPreco > 0 && (
            <p className={`mt-1 ${textoSuave}`}>{textoPecasSemPreco(pecasSemPreco)}</p>
          )}
        </div>
        <div className={cartao}>
          <p className={textoSuave}>Canais conectados</p>
          {conectada ? (
            <div className="mt-3 flex flex-col gap-3">
              <p className="text-sm">
                Mercado Livre
                {conta?.apelido ? ` · ${conta.apelido}` : ""}
              </p>
              <ImportarAnuncios action={importarAnuncios} />
              <DesconectarMercadoLivre action={desconectarMercadoLivre} />
            </div>
          ) : (
            <div className="mt-3 flex flex-col gap-3">
              {reconectar && (
                <p className="text-sm">Conecte o Mercado Livre de novo.</p>
              )}
              <p className="text-sm">
                {/* Âncora comum: o Link do Next.js prefetcha a rota e, no modo simulado, conecta sozinho. */}
                <a href="/api/integracoes/mercadolivre/conectar" className={botao}>
                  Conectar Mercado Livre
                </a>
              </p>
              <p className={textoSuave}>
                Amazon em breve.{" "}
                <Link href="/pecas" className="underline">
                  Cadastre suas peças
                </Link>{" "}
                e os links do Enjoei enquanto isso.
              </p>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
