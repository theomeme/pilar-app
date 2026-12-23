import Link from "next/link";
import { DesconectarMercadoLivre } from "@/components/desconectar-mercado-livre";
import { ImportarAnuncios } from "@/components/importar-anuncios";
import { IconeInfo, IconeLink, IconePecas, LogoCanal } from "@/components/icones";
import { botao, botaoSecundario, cartao, selo, textoSuave, titulo } from "@/components/estilos";
import { contaPrecisaReconectar } from "@/lib/mercado-livre/conta";
import { mensagemMl } from "@/lib/mercado-livre/mensagens";
import { createClient } from "@/lib/supabase/server";
import { desconectarMercadoLivre, importarAnuncios } from "../painel/actions";

export const metadata = { title: "Canais · Pilar" };

function textoUltimaImportacao(iso: string | null): string {
  if (!iso) return "Ainda não houve";
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return "Ainda não houve";
  const hoje = new Date();
  const mesmoDia =
    data.getFullYear() === hoje.getFullYear() &&
    data.getMonth() === hoje.getMonth() &&
    data.getDate() === hoje.getDate();
  const hora = data.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  if (mesmoDia) return `Hoje, ${hora}`;
  return `${data.toLocaleDateString("pt-BR")}, ${hora}`;
}

export default async function CanaisPage({
  searchParams,
}: {
  searchParams: Promise<{ ml?: string }>;
}) {
  const { ml } = await searchParams;
  const aviso = mensagemMl(ml);

  const supabase = await createClient();
  const [{ data: conta }, { data: anunciosMl }, { data: anunciosEnjoei }] = await Promise.all([
    supabase
      .from("contas_canal")
      .select("id, apelido, access_token_cifrado, refresh_token_cifrado")
      .eq("canal", "mercado_livre")
      .maybeSingle(),
    supabase
      .from("anuncios")
      .select("id, produto_id, status, atualizado_em")
      .eq("canal", "mercado_livre"),
    supabase.from("anuncios").select("id").eq("canal", "enjoei"),
  ]);

  const reconectar = conta ? contaPrecisaReconectar(conta) : false;
  const conectada = Boolean(conta) && !reconectar;
  const ativos = (anunciosMl ?? []).filter((a) => a.status === "ativo").length;
  const vinculadas = new Set((anunciosMl ?? []).map((a) => a.produto_id).filter(Boolean)).size;
  const ultima = (anunciosMl ?? [])
    .map((a) => a.atualizado_em)
    .filter(Boolean)
    .sort()
    .at(-1) ?? null;
  const enjoeiVinculados = (anunciosEnjoei ?? []).length;

  return (
    <>
      <h1 className={titulo}>Canais de venda</h1>
      <p className={`mt-2 ${textoSuave}`}>Importe anúncios do Mercado Livre ou vincule os do Enjoei.</p>
      {aviso && (
        <p role="status" className="mt-6 rounded-lg bg-aviso-fundo p-4 text-sm text-aviso">
          {aviso}
        </p>
      )}

      <section className={`mt-6 ${cartao}`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <LogoCanal canal="mercado_livre" className="size-10" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold">Mercado Livre</h2>
                {conectada && <span className={selo.sucesso}>Conectado</span>}
              </div>
              <p className={`mt-1 ${textoSuave}`}>
                {conectada
                  ? `${conta?.apelido ? `${conta.apelido} · ` : ""}Conta principal`
                  : reconectar
                    ? "Conecte o Mercado Livre de novo."
                    : "Traga seus anúncios para o Pilar."}
              </p>
            </div>
          </div>
          {conectada ? (
            <ImportarAnuncios action={importarAnuncios} apelido={conta?.apelido} />
          ) : (
            <a href="/api/integracoes/mercadolivre/conectar" className={botao}>
              Conectar Mercado Livre
            </a>
          )}
        </div>

        {conectada && (
          <>
            <div className="mt-5 grid gap-4 border-t border-borda pt-5 sm:grid-cols-3">
              <div>
                <p className={textoSuave}>Anúncios ativos</p>
                <p className="mt-1 text-2xl font-bold">{ativos}</p>
              </div>
              <div>
                <p className={textoSuave}>Peças vinculadas</p>
                <p className="mt-1 text-2xl font-bold">{vinculadas}</p>
              </div>
              <div>
                <p className={textoSuave}>Última importação</p>
                <p className="mt-1 text-2xl font-bold">{textoUltimaImportacao(ultima)}</p>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-borda pt-4">
              <p className={`flex items-center gap-2 ${textoSuave}`}>
                <IconeInfo className="size-4" />
                Ao importar, o Pilar atualiza as peças já vinculadas.
              </p>
              <DesconectarMercadoLivre action={desconectarMercadoLivre} />
            </div>
          </>
        )}
      </section>

      <section className={`mt-4 ${cartao}`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <LogoCanal canal="enjoei" className="size-10" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold">Enjoei</h2>
                <span className={selo.info}>Manual</span>
              </div>
              <p className={`mt-1 ${textoSuave}`}>
                Cole o link do anúncio na ficha da peça. Registre cada venda no Pilar.
              </p>
              <p className="mt-3 flex items-center gap-2 text-sm text-suave">
                <IconeLink className="size-4" />
                {enjoeiVinculados === 1
                  ? "1 anúncio vinculado"
                  : `${enjoeiVinculados} anúncios vinculados`}
              </p>
            </div>
          </div>
          <Link href="/pecas" className={botaoSecundario}>
            <IconePecas className="size-4" />
            Ver peças
          </Link>
        </div>
      </section>

      <section className={`mt-4 ${cartao}`}>
        <div className="flex items-start gap-3">
          <LogoCanal canal="amazon" className="size-10" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold">Amazon</h2>
              <span className={selo.neutro}>Em breve</span>
            </div>
            <p className={`mt-1 ${textoSuave}`}>O Pilar ainda não se conecta à Amazon.</p>
          </div>
        </div>
      </section>
    </>
  );
}
