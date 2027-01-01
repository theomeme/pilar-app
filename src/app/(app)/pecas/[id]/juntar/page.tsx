import { ArrowLeft, ArrowLeftRight, ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ConfirmarJuncao } from "@/components/confirmar-juncao";
import { botaoSecundario, campo, cartao, linkAcao, selo, subtitulo, textoSuave, titulo } from "@/components/estilos";
import { MiniaturaPeca } from "@/components/lista-pecas";
import { nomeCanal, nomeStatusAnuncio } from "@/lib/anuncio";
import { reais } from "@/lib/dinheiro";
import { lerFiltros } from "@/lib/filtros-pecas";
import { candidatas, preverJuncao, type AnuncioDaJuncao, type PecaDaJuncao } from "@/lib/juncao";
import { fotoDaPeca, unidades } from "@/lib/pecas";
import { createClient } from "@/lib/supabase/server";
import { juntarPecas } from "./actions";

export const metadata = { title: "Juntar peças · Pilar" };

type Cliente = Awaited<ReturnType<typeof createClient>>;

async function buscarPeca(supabase: Cliente, id: string): Promise<{ peca: PecaDaJuncao | null; falhou: boolean }> {
  const { data: peca, error } = await supabase
    .from("produtos")
    .select("id, titulo, sku, quantidade, custo_centavos, anuncios(id, canal, status, url, id_externo)")
    .eq("id", id)
    .maybeSingle();
  // 22P02: o id da URL não é um uuid, então a peça não existe.
  return { peca, falhou: !!error && error.code !== "22P02" };
}

export default async function JuntarPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, parametros] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const { peca, falhou } = await buscarPeca(supabase, id);
  if (falhou) return <FalhaAoCarregar voltar={`/pecas/${id}`} rotulo="Voltar para a peça" />;
  if (!peca) notFound();

  if (typeof parametros.com === "string" && parametros.com !== id) {
    const escolhida = await buscarPeca(supabase, parametros.com);
    if (escolhida.falhou) return <FalhaAoCarregar voltar={`/pecas/${id}/juntar`} rotulo="Escolher outra peça" />;
    if (!escolhida.peca) notFound();
    return <Comparacao supabase={supabase} sai={peca} fica={escolhida.peca} />;
  }
  return <Escolha supabase={supabase} peca={peca} busca={lerFiltros(parametros).busca} />;
}

function FalhaAoCarregar({ voltar, rotulo }: { voltar: string; rotulo: string }) {
  return (
    <>
      <Link href={voltar} className={linkAcao}><ArrowLeft size={17} aria-hidden="true" /> {rotulo}</Link>
      <h1 className={`mt-4 ${titulo}`}>Juntar peças</h1>
      <p role="alert" className="mt-2 text-sm text-erro">Não foi possível carregar as peças. Tente novamente.</p>
    </>
  );
}

async function Escolha({ supabase, peca, busca }: { supabase: Cliente; peca: PecaDaJuncao; busca: string }) {
  const resultado = await candidatas(supabase, peca, busca);

  return (
    <>
      <Link href={`/pecas/${peca.id}`} className={linkAcao}><ArrowLeft size={17} aria-hidden="true" /> Voltar para a peça</Link>
      <h1 className={`mt-4 ${titulo}`}>É a mesma peça que…</h1>
      <p className={`mt-2 mb-6 break-words ${textoSuave}`}>
        Escolha a peça que você já tinha cadastrado. Os anúncios de <strong className="text-tinta">{peca.titulo}</strong> passam para ela.
      </p>

      <section className={cartao} aria-labelledby="candidatas-titulo">
        <form role="search" className="flex gap-2.5">
          <label className="relative block min-w-0 flex-1 md:max-w-[464px]">
            <Search className="pointer-events-none absolute top-1/2 left-4 size-[19px] -translate-y-1/2 text-suave" aria-hidden="true" />
            <input
              name="busca"
              type="search"
              aria-label="Buscar por título ou SKU"
              placeholder="Buscar por título ou SKU"
              defaultValue={busca}
              maxLength={160}
              className={`${campo} w-full pl-11`}
            />
          </label>
          <button type="submit" className={botaoSecundario}>Buscar</button>
        </form>

        <h2 id="candidatas-titulo" className={`mt-6 ${subtitulo}`}>{busca ? "Resultado da busca" : "Títulos parecidos"}</h2>
        {!resultado ? (
          <p role="alert" className="mt-3 text-sm text-erro">Não foi possível carregar as peças. Tente novamente.</p>
        ) : resultado.pecas.length === 0 ? (
          <p className={`mt-3 ${textoSuave}`}>
            {busca ? "Nenhuma outra peça encontrada com essa busca." : "Nenhuma peça com título parecido. Busque pelo título ou SKU."}
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-borda">
            {resultado.pecas.map((candidata) => (
              <li key={candidata.id}>
                <Link href={`/pecas/${peca.id}/juntar?com=${candidata.id}`} className="flex min-h-[72px] items-center gap-3 py-3 hover:text-destaque">
                  <MiniaturaPeca foto={fotoDaPeca(candidata.anuncios)} />
                  <span className="min-w-0 flex-1">
                    <strong className="block break-words text-sm">{candidata.titulo}</strong>
                    <span className="mt-0.5 block text-xs text-suave">
                      {[
                        candidata.sku,
                        candidata.quantidade ? unidades(candidata.quantidade) : "Sem estoque",
                        [...new Set(candidata.anuncios.map(({ canal }) => nomeCanal(canal)))].join(" e ") || "Sem anúncio",
                      ].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <ChevronRight size={17} className="shrink-0 text-suave" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )}
        {resultado?.temMais && <p className={`mt-3 ${textoSuave}`}>Há mais peças com essa busca. Digite mais do título.</p>}
      </section>
    </>
  );
}

/** Devolve null quando a consulta falha: sem saber das vendas, não dá para prever o estoque. */
async function teveVenda(supabase: Cliente, anuncios: AnuncioDaJuncao[]): Promise<boolean | null> {
  if (!anuncios.length) return false;
  const { data, error } = await supabase.from("pedidos").select("id").in("anuncio_id", anuncios.map(({ id }) => id)).limit(1);
  return error ? null : Boolean(data?.length);
}

async function Comparacao({ supabase, sai, fica }: { supabase: Cliente; sai: PecaDaJuncao; fica: PecaDaJuncao }) {
  const saiTeveVenda = await teveVenda(supabase, sai.anuncios);
  if (saiTeveVenda === null) return <FalhaAoCarregar voltar={`/pecas/${sai.id}/juntar`} rotulo="Escolher outra peça" />;
  const { anuncios, enjoeiDescartado, confirmarEstoque } = preverJuncao(sai, fica, saiTeveVenda);
  const ativos = [...new Set(anuncios.filter(({ status }) => status === "ativo").map(({ canal }) => nomeCanal(canal)))];

  return (
    <>
      <Link href={`/pecas/${sai.id}/juntar`} className={linkAcao}><ArrowLeft size={17} aria-hidden="true" /> Escolher outra peça</Link>
      <h1 className={`mt-4 ${titulo}`}>Juntar as duas peças?</h1>
      <p className={`mt-2 mb-6 ${textoSuave}`}>Fica uma peça só, com um estoque e os anúncios das duas.</p>

      <div className="grid grid-cols-2 gap-3 md:gap-6">
        <CartaoPeca peca={fica} fica />
        <CartaoPeca peca={sai} />
      </div>
      <Link href={`/pecas/${fica.id}/juntar?com=${sai.id}`} className={`${linkAcao} mt-3 min-h-11`}>
        <ArrowLeftRight size={17} aria-hidden="true" /> Ficar com os dados da outra
      </Link>

      <section className={`mt-3 ${cartao}`} aria-labelledby="resultado-titulo">
        <h2 id="resultado-titulo" className={subtitulo}>Como a peça vai ficar</h2>
        <dl className="mt-4 grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
          <Dado rotulo="Estoque">{confirmarEstoque ? "Você informa abaixo" : unidades(fica.quantidade)}</Dado>
          <Dado rotulo="Custo unitário">{reais(fica.custo_centavos)}</Dado>
          <Dado rotulo="SKU">{fica.sku ?? "Sem SKU"}</Dado>
          <Dado rotulo="Anúncios"><ListaAnuncios anuncios={anuncios} /></Dado>
        </dl>
        <p className={`mt-5 ${textoSuave}`}>
          {sai.quantidade > 0 && !confirmarEstoque && fica.quantidade !== sai.quantidade
            ? `Os estoques não são somados: ${unidades(sai.quantidade)} da peça que sai não ${sai.quantidade === 1 ? "entra" : "entram"} na conta. Se o número estiver errado, ajuste na ficha depois de juntar.`
            : "Os estoques não são somados."}
        </p>
        {fica.quantidade === 0 && ativos.length > 0 && (
          <p className="mt-4 rounded-lg bg-aviso-fundo p-3.5 text-sm text-aviso">
            <strong>A peça está sem estoque.</strong> Pause o anúncio que continua ativo: {ativos.join(" e ")}.
          </p>
        )}
        <ConfirmarJuncao
          action={juntarPecas.bind(null, sai.id, fica.id)}
          estoqueMaximo={fica.quantidade}
          confirmarEstoque={confirmarEstoque}
          enjoeiDescartado={enjoeiDescartado}
          voltar={`/pecas/${sai.id}/juntar`}
        />
      </section>
    </>
  );
}

function CartaoPeca({ peca, fica = false }: { peca: PecaDaJuncao; fica?: boolean }) {
  return (
    <section aria-label={fica ? "Peça que fica" : "Peça que sai"} className={`min-w-0 rounded-2xl border bg-superficie p-4 md:p-7 ${fica ? "border-destaque" : "border-borda"}`}>
      <span className={fica ? selo.sucesso : selo.neutro}>{fica ? "Fica" : "Sai do catálogo"}</span>
      <h2 className="mt-3 text-sm font-bold break-words md:text-lg">{peca.titulo}</h2>
      <dl className="mt-4 grid gap-3 text-sm">
        <Dado rotulo="Estoque">{unidades(peca.quantidade)}</Dado>
        <Dado rotulo="Custo unitário">{reais(peca.custo_centavos)}</Dado>
        <Dado rotulo="SKU">{peca.sku ?? "Sem SKU"}</Dado>
        <Dado rotulo="Anúncios"><ListaAnuncios anuncios={peca.anuncios} /></Dado>
      </dl>
    </section>
  );
}

function Dado({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-suave">{rotulo}</dt>
      <dd className="mt-0.5 font-bold break-words">{children}</dd>
    </div>
  );
}

function ListaAnuncios({ anuncios }: { anuncios: AnuncioDaJuncao[] }) {
  if (!anuncios.length) return "Sem anúncio";
  return (
    <ul>
      {anuncios.map(({ id, canal, status, id_externo }) => (
        <li key={id}>
          {nomeCanal(canal)}
          <span className="font-normal text-suave"> · {[id_externo, nomeStatusAnuncio(status)].filter(Boolean).join(" · ")}</span>
        </li>
      ))}
    </ul>
  );
}
