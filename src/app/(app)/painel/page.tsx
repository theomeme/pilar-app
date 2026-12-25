import { ArrowRight, ChevronRight } from "lucide-react";
import Link from "next/link";
import { CabecalhoCatalogo } from "@/components/cabecalho-catalogo";
import { IdentidadeCanal } from "@/components/identidade-canal";
import { ImportarAnuncios } from "@/components/importar-anuncios";
import { ListaPecas } from "@/components/lista-pecas";
import { ResumoEstoque } from "@/components/resumo-estoque";
import { cartao, linkAcao, selo, subtitulo } from "@/components/estilos";
import { contaPrecisaReconectar } from "@/lib/mercado-livre/conta";
import { mensagemMl } from "@/lib/mercado-livre/mensagens";
import { CAMPOS_PECA, type PecaCatalogo } from "@/lib/pecas";
import { createClient } from "@/lib/supabase/server";
import { importarAnuncios } from "./actions";

export const metadata = { title: "Painel · Pilar" };

export default async function PainelPage({
  searchParams,
}: {
  searchParams: Promise<{ ml?: string }>;
}) {
  const { ml } = await searchParams;
  const aviso = mensagemMl(ml);
  const supabase = await createClient();
  const [
    { data: estoque, error: erroEstoque },
    { data: conta, error: erroConta },
    { data: recentes, error: erroRecentes },
    // A contagem é um HEAD: num 404 o cliente do Supabase devolve `error` null.
    // Já `count` vem null em qualquer falha.
    { count: total },
  ] = await Promise.all([
    supabase.from("valor_estoque").select("pecas, valor_centavos, pecas_sem_preco").maybeSingle(),
    supabase.from("contas_canal").select("id, apelido, access_token_cifrado, refresh_token_cifrado")
      .eq("canal", "mercado_livre").maybeSingle(),
    supabase.from("produtos").select(CAMPOS_PECA).order("criado_em", { ascending: false })
      .order("id").limit(5).overrideTypes<PecaCatalogo[], { merge: false }>(),
    supabase.from("produtos").select("id", { count: "exact", head: true }),
  ]);

  const reconectar = Boolean(conta && contaPrecisaReconectar(conta));
  const conectada = Boolean(conta) && !reconectar;
  const semPreco = Number(estoque?.pecas_sem_preco ?? 0);
  const canais = [
    { canal: "mercado_livre", nome: "Mercado Livre", status: erroConta ? null : conectada ? "Conectado" : reconectar ? "Reconectar" : "Conectar", classe: conectada ? selo.sucesso : selo.manual },
    { canal: "enjoei", nome: "Enjoei", status: "Manual", classe: selo.manual },
    { canal: "amazon", nome: "Amazon", status: "Em breve", classe: selo.neutro },
  ];

  return (
    <>
      <CabecalhoCatalogo importar={conectada ? <ImportarAnuncios action={importarAnuncios} apelido={conta?.apelido} secundario /> : undefined}>
        Painel
      </CabecalhoCatalogo>

      {aviso && <p role="status" className="mt-4 rounded-lg bg-aviso-fundo p-4 text-sm text-aviso">{aviso}</p>}

      <div className="mt-[19px] grid gap-4 md:mt-[26px] md:grid-cols-[2.06fr_1fr] md:gap-6">
        <ResumoEstoque
          estoque={erroEstoque ? null : {
            valor: Number(estoque?.valor_centavos ?? 0),
            quantidade: Number(estoque?.pecas ?? 0),
            comPreco: total === null ? null : Math.max(0, total - semPreco),
            semPreco,
          }}
        />

        <Link href="/canais" className="flex min-h-20 items-center gap-3 rounded-2xl border border-borda bg-superficie px-3.5 hover:border-contorno md:hidden">
          <span className="flex shrink-0 gap-1">
            {canais.map(({ canal }) => <IdentidadeCanal key={canal} canal={canal} />)}
          </span>
          <span className="min-w-0 flex-1">
            <strong className="block text-sm">Canais de venda</strong>
            {erroConta ? (
              <span role="alert" className="block text-xs text-erro">Não foi possível carregar os canais. Tente novamente.</span>
            ) : (
              <span className="block text-xs text-suave">{conectada ? "1 conectado" : "0 conectados"} · 1 manual</span>
            )}
          </span>
          <ChevronRight className="size-5 shrink-0 text-destaque" aria-hidden="true" />
        </Link>

        <section className={`hidden min-h-[252px] md:block ${cartao} md:px-6 md:py-5`} aria-labelledby="canais-titulo">
          <div className="flex min-h-7 flex-wrap items-center justify-between gap-x-2">
            <h2 id="canais-titulo" className={subtitulo}>Canais de venda</h2>
            <Link href="/canais" className={linkAcao}>Gerenciar <ArrowRight size={17} aria-hidden="true" /></Link>
          </div>
          <ul className="mt-2 divide-y divide-borda">
            {canais.map(({ canal, nome, status, classe }) => (
              <li key={canal} className="flex min-h-[58px] items-center gap-3 py-2">
                <IdentidadeCanal canal={canal} />
                <div className="min-w-0 flex-1">
                  <strong className="block text-sm">{nome}</strong>
                  {!status && <p role="alert" className="text-xs text-erro">Não foi possível carregar a conta. Tente novamente.</p>}
                </div>
                {status && (canal === "mercado_livre" && !conectada ? (
                  <a
                    href="/api/integracoes/mercadolivre/conectar"
                    className={`${classe} hover:underline`}
                    aria-label={reconectar ? "Reconectar Mercado Livre" : "Conectar Mercado Livre"}
                  >
                    {status}
                  </a>
                ) : <span className={classe}>{status}</span>)}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section aria-labelledby="pecas-recentes-titulo" className="mt-6 md:mt-7 md:rounded-2xl md:border md:border-borda md:bg-superficie">
        <div className="flex items-center justify-between gap-3 pb-3 md:min-h-[68px] md:px-6 md:py-0">
          <h2 id="pecas-recentes-titulo" className={subtitulo}>Peças recentes</h2>
          <Link href="/pecas" className={linkAcao}>Ver todas <ArrowRight size={17} aria-hidden="true" /></Link>
        </div>
        <div className="rounded-2xl border border-borda bg-superficie md:border-0 md:pb-1">
          {erroRecentes ? (
            <p role="alert" className="px-6 py-5 text-sm text-erro">Não foi possível carregar as peças. Tente novamente.</p>
          ) : recentes?.length ? (
            <ListaPecas pecas={recentes} recentes />
          ) : (
            <p className="px-6 py-5 text-sm text-suave">Nenhuma peça cadastrada ainda.</p>
          )}
        </div>
      </section>
    </>
  );
}
