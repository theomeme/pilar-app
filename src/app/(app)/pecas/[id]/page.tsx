import { ArrowLeft, Combine } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AnunciosVinculados } from "@/components/anuncios-vinculados";
import { botaoSecundario, cartao, linkAcao, subtitulo, textoSuave, titulo } from "@/components/estilos";
import { ExcluirPeca } from "@/components/excluir-peca";
import { SeloEstoque } from "@/components/lista-pecas";
import { PecaForm } from "@/components/peca-form";
import { VendaEnjoei } from "@/components/venda-enjoei";
import { VendaMercadoLivre } from "@/components/venda-mercado-livre";
import { centavosParaCampo } from "@/lib/dinheiro";
import { buscarSituacoesDePausa } from "@/lib/pausas";
import { sincronizacaoLiberada } from "@/lib/sincronizacao/opcoes";
import { fotoDaPeca } from "@/lib/pecas";
import { createClient } from "@/lib/supabase/server";
import { atualizarPeca, excluirPeca, venderNoEnjoei } from "../actions";

export const metadata = { title: "Peça · Pilar" };

export default async function PecaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{ juntada?: string }>;
}) {
  const { id } = await params;
  const juntada = (await searchParams)?.juntada === "1";
  const supabase = await createClient();
  const { data: peca, error: erroPeca } = await supabase
    .from("produtos")
    .select("id, titulo, sku, quantidade, custo_centavos, atualizado_em, anuncios(id, canal, url, status, id_externo, preco_centavos, foto_url)")
    .eq("id", id)
    .maybeSingle();
  // 22P02: o id da URL não é um uuid, então a peça não existe.
  if (erroPeca && erroPeca.code !== "22P02") {
    return (
      <>
        <Link href="/pecas" className={linkAcao}><ArrowLeft size={17} aria-hidden="true" /> Peças</Link>
        <h1 className={`mt-4 ${titulo}`}>Peça</h1>
        <p role="alert" className="mt-2 text-sm text-erro">Não foi possível carregar a peça. Tente novamente.</p>
      </>
    );
  }
  if (!peca) notFound();

  const enjoei = peca.anuncios?.find((anuncio) => anuncio.canal === "enjoei");
  const importados = (peca.anuncios ?? []).filter((anuncio) => anuncio.canal === "mercado_livre").map(({ id }) => id);
  const [ultimaVenda, vendaMercadoLivre, pausas] = await Promise.all([
    enjoei && peca.quantidade === 0
      ? supabase.from("pedidos").select("bruto_centavos, vendido_em").eq("anuncio_id", enjoei.id)
        .order("vendido_em", { ascending: false }).limit(1).maybeSingle()
      : null,
    importados.length > 0
      ? supabase.from("pedidos").select("quantidade, vendido_em, cancelado_em").in("anuncio_id", importados)
        .order("vendido_em", { ascending: false }).limit(1).maybeSingle()
      : null,
    peca.anuncios?.length ? buscarSituacoesDePausa(supabase, peca.id) : [],
  ]);

  return (
    <>
      <Link href="/pecas" className={linkAcao}><ArrowLeft size={17} aria-hidden="true" /> Peças</Link>
      <div className="mt-4 mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <h1 className={`min-w-0 break-words ${titulo}`}>{peca.titulo}</h1>
          <SeloEstoque quantidade={peca.quantidade} />
        </div>
        <ExcluirPeca action={excluirPeca.bind(null, peca.id)} titulo={peca.titulo} />
      </div>

      {juntada && (
        <p role="status" className="mb-6 rounded-lg bg-sucesso-fundo p-3.5 text-sm font-semibold text-sucesso">
          Peças juntadas. Agora é uma peça só, com um estoque.
        </p>
      )}

      <div className="grid items-start gap-6 md:grid-cols-[2.06fr_1fr]">
        <PecaForm
          action={atualizarPeca.bind(null, peca.id, peca.atualizado_em)}
          versao={peca.atualizado_em}
          rotulo="Salvar alterações"
          valores={{
            titulo: peca.titulo,
            sku: peca.sku,
            quantidade: peca.quantidade,
            custo: `R$ ${centavosParaCampo(peca.custo_centavos)}`,
            enjoei: enjoei?.url,
            precoEnjoei: enjoei?.preco_centavos ? `R$ ${centavosParaCampo(enjoei.preco_centavos)}` : undefined,
          }}
        />
        <aside className="grid min-w-0 gap-6">
          <AnunciosVinculados anuncios={peca.anuncios} pausas={pausas} pausaLiberada={sincronizacaoLiberada("pausa")} />
          {pausas === null && <p role="alert" className="text-sm text-erro">Não foi possível conferir a pausa. Recarregue a ficha.</p>}
          {vendaMercadoLivre && (
            <VendaMercadoLivre venda={vendaMercadoLivre.data} erro={Boolean(vendaMercadoLivre.error)} />
          )}
          {enjoei && (
            <VendaEnjoei
              action={venderNoEnjoei.bind(null, peca.id)}
              titulo={peca.titulo}
              sku={peca.sku}
              quantidade={peca.quantidade}
              preco={enjoei.preco_centavos ?? null}
              foto={fotoDaPeca(peca.anuncios)}
              venda={ultimaVenda?.data}
              erroVenda={Boolean(ultimaVenda?.error)}
              pausaAutomatica={sincronizacaoLiberada("pausa") && Boolean(pausas?.some(({ automatica }) => automatica))}
            />
          )}
          {importados.length > 0 && (
            <section className={cartao} aria-labelledby="juntar-titulo">
              <h2 id="juntar-titulo" className={subtitulo}>Peça repetida?</h2>
              <p className={`mt-2 ${textoSuave}`}>
                Se você já tinha cadastrado esta peça, junte as duas para ter um estoque só.
              </p>
              <Link href={`/pecas/${peca.id}/juntar`} className={`${botaoSecundario} mt-5 w-full`}>
                <Combine size={17} aria-hidden="true" />
                É a mesma peça que…
              </Link>
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
