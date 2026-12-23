import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { reais } from "@/lib/dinheiro";
import { textoPecasEmEstoque, textoPecasSemPreco } from "@/lib/estoque";
import { contaPrecisaReconectar } from "@/lib/mercado-livre/conta";
import { mensagemMl } from "@/lib/mercado-livre/mensagens";
import { DesconectarMercadoLivre } from "@/components/desconectar-mercado-livre";
import { ImportarAnuncios } from "@/components/importar-anuncios";
import { botao, botaoSecundario, cartao, selo, textoSuave, titulo } from "@/components/estilos";
import { Arcos } from "@/components/marca";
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
      <div className="flex items-center justify-between gap-4">
        <h1 className={titulo}>Painel</h1>
        <Link href="/pecas/nova" className={botaoSecundario}>
          Nova peça
        </Link>
      </div>
      {aviso && (
        <p role="status" className="mt-6 rounded-lg bg-aviso-fundo p-4 text-sm text-aviso">
          {aviso}
        </p>
      )}
      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-[3fr_2fr]">
        <section className="relative isolate flex min-h-64 flex-col justify-end overflow-hidden rounded-2xl bg-painel p-6 text-white sm:min-h-80 sm:p-8">
          <Arcos className="absolute right-6 -bottom-2 -z-10 h-[88%] max-h-80 text-white/8 sm:right-8" />
          <p className="text-white/80">Valor do estoque (preço de venda)</p>
          <p className="mt-2 font-titulo text-[clamp(2.25rem,11vw,3.75rem)] leading-tight tracking-tight">
            {reais(estoque?.valor_centavos ?? 0)}
          </p>
          <p className="mt-4">{textoPecasEmEstoque(estoque?.pecas ?? 0)}</p>
          {pecasSemPreco > 0 && (
            <p className="text-sm text-white/80">{textoPecasSemPreco(pecasSemPreco)}</p>
          )}
        </section>
        <section className={cartao} aria-labelledby="canais-titulo">
          <h2 id="canais-titulo" className="text-lg font-semibold">
            Canais
          </h2>
          <ul className="mt-1 divide-y divide-borda">
            <li className="py-4">
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 font-medium break-words">
                  Mercado Livre
                  {conectada && conta?.apelido ? ` · ${conta.apelido}` : ""}
                </p>
                {conectada && <span className={selo.sucesso}>Conectado</span>}
              </div>
              {conectada ? (
                <div className="mt-3 flex flex-wrap gap-3">
                  <ImportarAnuncios action={importarAnuncios} />
                  <DesconectarMercadoLivre action={desconectarMercadoLivre} />
                </div>
              ) : (
                <>
                  <p className={`mt-1 ${textoSuave}`}>
                    {reconectar
                      ? "Conecte o Mercado Livre de novo."
                      : "Traga seus anúncios para o Pilar."}
                  </p>
                  {/* Âncora comum: o Link do Next.js prefetcha a rota e, no modo simulado, conecta sozinho. */}
                  <a
                    href="/api/integracoes/mercadolivre/conectar"
                    className={`mt-3 w-full ${botao}`}
                  >
                    Conectar Mercado Livre
                  </a>
                </>
              )}
            </li>
            <li className="py-4">
              <p className="font-medium">Enjoei</p>
              <p className={`mt-1 ${textoSuave}`}>
                <Link href="/pecas" className="text-destaque underline">
                  Cadastre suas peças
                </Link>{" "}
                com o link do anúncio e registre as vendas à mão.
              </p>
            </li>
            <li className="flex items-center justify-between gap-3 pt-4">
              <p className="font-medium">Amazon</p>
              <span className={selo.neutro}>Em breve</span>
            </li>
          </ul>
        </section>
      </div>
    </>
  );
}
