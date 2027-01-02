import { Box, Info, Link2 } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DesconectarMercadoLivre } from "@/components/desconectar-mercado-livre";
import { botao, botaoSecundario, cartao, linkAcao, selo, subtitulo, textoSuave, titulo } from "@/components/estilos";
import { IdentidadeCanal } from "@/components/identidade-canal";
import { ImportarAnuncios } from "@/components/importar-anuncios";
import { PreferenciaAlertasPausa } from "@/components/preferencia-alertas-pausa";
import { SincronizacaoMercadoLivre } from "@/components/sincronizacao-mercado-livre";
import { urlPecas } from "@/lib/filtros-pecas";
import { contaPrecisaReconectar } from "@/lib/mercado-livre/conta";
import { modoSimulado } from "@/lib/mercado-livre/oauth";
import { sincronizacaoLiberada } from "@/lib/sincronizacao/opcoes";
import { createClient } from "@/lib/supabase/server";
import { desconectarMercadoLivre, importarAnuncios } from "../painel/actions";
import { configurarAlertasPausa, configurarSincronizacao, ligarBaixaVendas, simularVenda, simularVendaAnterior, sincronizarAgora } from "./actions";

export const metadata = { title: "Canais de venda · Pilar" };

const dataAtualizacao = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

export default async function CanaisPage({ searchParams }: { searchParams: Promise<{ importar?: string }> }) {
  const { importar } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const [
    { data: conta, error: erroConta },
    // A contagem é um HEAD: num 404 o cliente do Supabase devolve `error` null.
    // Já `count` vem null em qualquer falha.
    { count: enjoei },
    preferencia,
  ] = await Promise.all([
    supabase.from("contas_canal").select("id, apelido, id_externo, access_token_cifrado, refresh_token_cifrado")
      .eq("canal", "mercado_livre").maybeSingle(),
    supabase.from("anuncios").select("id", { count: "exact", head: true })
      .eq("canal", "enjoei").not("produto_id", "is", null),
    supabase.from("preferencias_notificacao").select("alertas_pausa_email").maybeSingle(),
  ]);

  const reconectar = Boolean(conta && contaPrecisaReconectar(conta));
  const conectada = Boolean(conta) && !reconectar;
  const liberadas = (["vendas", "pausa"] as const).filter(sincronizacaoLiberada);
  const [ativos, vinculadas, atualizacao, sincronizacao, importados, primeiraImportacao, pontoLoja] = conta ? await Promise.all([
    supabase.from("anuncios").select("id", { count: "exact", head: true })
      .eq("conta_id", conta.id).eq("status", "ativo"),
    supabase.from("produtos").select("id, anuncios!inner()", { count: "exact", head: true })
      .eq("anuncios.conta_id", conta.id),
    supabase.from("anuncios").select("atualizado_em")
      .eq("conta_id", conta.id).order("atualizado_em", { ascending: false }).limit(1).maybeSingle(),
    // Sem linha, o vendedor nunca ligou nada.
    liberadas.length > 0
      ? supabase.from("sincronizacao_conta").select("vendas_ativas, pausa_ativa, vendas_conferidas_em, vendas_desde, ultimo_erro")
        .eq("conta_id", conta.id).maybeSingle()
      : null,
    // Desconectar zera anuncios.conta_id. A escolha precisa dos anúncios do vendedor, não da conta atual.
    supabase.from("anuncios").select("id", { count: "exact", head: true })
      .eq("user_id", user.id).eq("canal", "mercado_livre"),
    supabase.from("anuncios").select("criado_em")
      .eq("user_id", user.id).eq("canal", "mercado_livre").order("criado_em").limit(1).maybeSingle(),
    // Desconectar apaga sincronizacao_conta. O ponto desta loja continua em ponto_baixa_loja.
    liberadas.length > 0 && conta.id_externo
      ? supabase.from("ponto_baixa_loja").select("vendas_desde, vendas_conferidas_em")
        .eq("user_id", user.id).eq("id_externo", conta.id_externo).maybeSingle()
      : null,
  ]) : [null, null, null, null, null, null, null];
  const situacao = sincronizacao?.data;
  const anunciosImportados = importados?.count;
  const falhaDosAnuncios = Boolean(
    sincronizacao && (importados?.error || anunciosImportados == null || primeiraImportacao?.error || pontoLoja?.error),
  );
  const pontoSalvo = pontoLoja?.data;
  const desde = situacao?.vendas_conferidas_em
    ?? situacao?.vendas_desde
    ?? pontoSalvo?.vendas_conferidas_em
    ?? pontoSalvo?.vendas_desde
    ?? null;
  const opcoes = liberadas.map((opcao) => ({
    opcao,
    ligada: Boolean(opcao === "vendas" ? situacao?.vendas_ativas : situacao?.pausa_ativa),
  }));

  return (
    <>
      <h1 className={titulo}>Canais de venda</h1>
      <p className={`mt-2 ${textoSuave}`}>Importe anúncios do Mercado Livre ou vincule os do Enjoei.</p>

      <div className="mt-7 space-y-6">
        <section className={cartao} aria-labelledby="mercado-livre-titulo">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center md:gap-5">
            <div className="flex min-w-0 flex-1 items-center gap-4 md:gap-5">
              <IdentidadeCanal canal="mercado_livre" tamanho={56} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 id="mercado-livre-titulo" className={subtitulo}>Mercado Livre</h2>
                  {!erroConta && (
                    <span className={conectada ? selo.sucesso : reconectar ? selo.aviso : selo.neutro}>
                      {conectada ? "Conectado" : reconectar ? "Reconectar" : "Desconectado"}
                    </span>
                  )}
                </div>
                {erroConta ? (
                  <p role="alert" className="mt-1 text-sm text-erro">Não foi possível carregar a conta. Tente novamente.</p>
                ) : (
                  <p className={`mt-1 break-words ${textoSuave}`}>
                    {conectada ? [conta?.apelido, "Conta principal"].filter(Boolean).join(" · ")
                      : reconectar ? "Conecte o Mercado Livre de novo."
                        : "Conecte a sua conta para trazer anúncios para o catálogo."}
                  </p>
                )}
              </div>
            </div>
            {conectada ? (
              <ImportarAnuncios action={importarAnuncios} apelido={conta?.apelido} iniciarAberto={importar === "1"} />
            ) : !erroConta && (
              <a href="/api/integracoes/mercadolivre/conectar" className={botao}>
                {reconectar ? "Reconectar Mercado Livre" : "Conectar Mercado Livre"}
              </a>
            )}
          </div>
          {conta && (
            <>
              <dl className="mt-6 grid grid-cols-2 gap-4 border-y border-borda py-5 md:grid-cols-4 md:py-6">
                <div>
                  <dt className="text-sm text-suave">Anúncios ativos</dt>
                  <dd className="mt-1 text-2xl font-bold">{ativos?.count ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-sm text-suave">Peças vinculadas</dt>
                  <dd className="mt-1 text-2xl font-bold">{vinculadas?.count ?? "—"}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-sm text-suave">Última atualização dos anúncios</dt>
                  <dd className="mt-1 text-xl font-bold">
                    {atualizacao?.data ? dataAtualizacao.format(new Date(atualizacao.data.atualizado_em)) : "—"}
                  </dd>
                </div>
              </dl>
              {sincronizacao?.error || falhaDosAnuncios ? (
                <p role="alert" className="border-b border-borda py-4 text-sm text-erro">
                  Não foi possível carregar a sincronização. Tente novamente.
                </p>
              ) : sincronizacao && (
                <SincronizacaoMercadoLivre
                  opcoes={opcoes}
                  vendasConferidasEm={situacao?.vendas_conferidas_em && dataAtualizacao.format(new Date(situacao.vendas_conferidas_em))}
                  ultimoErro={situacao?.ultimo_erro}
                  configurar={configurarSincronizacao}
                  ligarBaixa={ligarBaixaVendas}
                  ponto={{
                    desde,
                    importadaEm: primeiraImportacao?.data?.criado_em ?? null,
                    jaLigou: Boolean(pontoSalvo),
                  }}
                  temAnuncios={(anunciosImportados ?? 0) > 0}
                  testes={modoSimulado() ? { sincronizarAgora, simularVenda, simularVendaAnterior } : undefined}
                />
              )}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <p className="flex items-center gap-2 text-sm text-suave">
                  <Info size={17} className="shrink-0" aria-hidden="true" />
                  Ao importar, o Pilar atualiza as peças já vinculadas.
                </p>
                <div className="flex flex-wrap items-center gap-x-6">
                  {conectada && (
                    <a href="/api/integracoes/mercadolivre/conectar" className={`${linkAcao} min-h-10`}>Reconectar conta</a>
                  )}
                  <DesconectarMercadoLivre
                    action={desconectarMercadoLivre}
                    sincronizando={opcoes.some(({ ligada }) => ligada)}
                  />
                </div>
              </div>
            </>
          )}
        </section>

        <section className={`flex flex-col gap-4 ${cartao} sm:flex-row sm:items-center md:gap-5`} aria-labelledby="enjoei-titulo">
          <div className="flex min-w-0 flex-1 items-center gap-4 md:gap-5">
            <IdentidadeCanal canal="enjoei" tamanho={56} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-3">
                <h2 id="enjoei-titulo" className={subtitulo}>Enjoei</h2>
                <span className={selo.manual}>Manual</span>
              </div>
              <p className={`mt-1 ${textoSuave}`}>Cole o link do anúncio na ficha da peça. Registre cada venda no Pilar.</p>
              {enjoei === null ? (
                <p role="alert" className="mt-3 text-sm text-erro">Não foi possível carregar os anúncios. Tente novamente.</p>
              ) : (
                <p className="mt-3 flex items-center gap-2 text-sm font-bold text-destaque">
                  <Link2 size={17} className="shrink-0" aria-hidden="true" />
                  {enjoei} {enjoei === 1 ? "anúncio vinculado" : "anúncios vinculados"}
                </p>
              )}
            </div>
          </div>
          <Link href={urlPecas({ canal: "enjoei" })} className={botaoSecundario}>
            <Box size={17} aria-hidden="true" />
            Ver peças
          </Link>
        </section>

        <PreferenciaAlertasPausa recebe={preferencia.data?.alertas_pausa_email === true}
          erro={Boolean(preferencia.error)} salvar={configurarAlertasPausa} />

        <section className={`flex min-h-32 items-center gap-4 ${cartao} md:gap-5`} aria-labelledby="amazon-titulo">
          <IdentidadeCanal canal="amazon" tamanho={56} />
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h2 id="amazon-titulo" className={subtitulo}>Amazon</h2>
              <span className={selo.neutro}>Em breve</span>
            </div>
            <p className={`mt-1 ${textoSuave}`}>O Pilar ainda não se conecta à Amazon.</p>
          </div>
        </section>
      </div>
    </>
  );
}
