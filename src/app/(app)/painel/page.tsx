import Image from "next/image";
import Link from "next/link";
import caixas from "@/assets/caixas-painel.png";
import { ImportarAnuncios } from "@/components/importar-anuncios";
import { IconeMais, IconeOlho, IconeSeta, LogoCanal } from "@/components/icones";
import { PecasTabela, type PecaLista } from "@/components/pecas-tabela";
import { botao, cartao, selo, titulo } from "@/components/estilos";
import { reais } from "@/lib/dinheiro";
import { textoPecasSemPreco } from "@/lib/estoque";
import { contaPrecisaReconectar } from "@/lib/mercado-livre/conta";
import { mensagemMl } from "@/lib/mercado-livre/mensagens";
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
  const [{ data: estoque }, { data: conta }, { data: pecas }] = await Promise.all([
    supabase.from("valor_estoque").select("pecas, valor_centavos, pecas_sem_preco").maybeSingle(),
    supabase
      .from("contas_canal")
      .select("id, apelido, access_token_cifrado, refresh_token_cifrado")
      .eq("canal", "mercado_livre")
      .maybeSingle(),
    supabase
      .from("produtos")
      .select("id, titulo, sku, quantidade, custo_centavos, anuncios(canal, status, preco_centavos, atualizado_em)")
      .order("criado_em", { ascending: false }),
  ]);

  const reconectar = conta ? contaPrecisaReconectar(conta) : false;
  const conectada = Boolean(conta) && !reconectar;
  const pecasSemPreco = estoque?.pecas_sem_preco ?? 0;
  const emEstoque = estoque?.pecas ?? 0;
  const catalogo = (pecas ?? []) as PecaLista[];
  const comPreco = catalogo.filter((peca) =>
    (peca.anuncios ?? []).some((anuncio) => anuncio.preco_centavos != null),
  ).length;
  const recentes = catalogo.slice(0, 5);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className={titulo}>Painel</h1>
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
      {aviso && (
        <p role="status" className="mt-6 rounded-lg bg-aviso-fundo p-4 text-sm text-aviso">
          {aviso}
        </p>
      )}

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(18rem,1fr)]">
        <section className="relative overflow-hidden rounded-2xl bg-painel p-5 text-white sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="flex items-center gap-2 text-sm text-white/80">
                Valor do estoque
                <IconeOlho className="size-4" />
              </p>
              <p className="mt-2 text-4xl font-bold tracking-tight sm:text-5xl">
                {reais(estoque?.valor_centavos ?? 0)}
              </p>
              <p className="mt-2 text-sm text-painel-suave">Soma dos preços de venda</p>
            </div>
            <Image
              src={caixas}
              alt=""
              className="h-20 w-auto sm:h-28 lg:h-32"
            />
          </div>
          <div className="mt-5 grid grid-cols-3 gap-3 border-t border-white/15 pt-4">
            <div>
              <p className="text-2xl font-bold">{emEstoque}</p>
              <p className="text-sm text-painel-suave">Em estoque</p>
            </div>
            <div className="border-l border-white/15 pl-3">
              <p className="text-2xl font-bold">{comPreco}</p>
              <p className="text-sm text-painel-suave">Com preço</p>
            </div>
            <div className="border-l border-white/15 pl-3">
              <p className="text-2xl font-bold">{pecasSemPreco}</p>
              <p className="text-sm text-painel-suave">Sem preço</p>
            </div>
          </div>
          {pecasSemPreco > 0 && (
            <p className="mt-3 text-sm text-painel-suave">{textoPecasSemPreco(pecasSemPreco)}</p>
          )}
        </section>

        <section className={`${cartao} hidden md:block`} aria-labelledby="canais-titulo">
          <div className="flex items-center justify-between gap-3">
            <h2 id="canais-titulo" className="text-lg font-semibold">
              Canais de venda
            </h2>
            <Link href="/canais" className="inline-flex items-center gap-1 text-sm font-semibold text-primaria">
              Gerenciar
              <IconeSeta className="size-4" />
            </Link>
          </div>
          <ul className="mt-2 divide-y divide-borda">
            <li className="flex items-center gap-3 py-3">
              <LogoCanal canal="mercado_livre" />
              <p className="min-w-0 flex-1 font-medium">Mercado Livre</p>
              {conectada ? (
                <span className={selo.sucesso}>Conectado</span>
              ) : (
                <span className={selo.neutro}>{reconectar ? "Reconectar" : "Desconectado"}</span>
              )}
            </li>
            <li className="flex items-center gap-3 py-3">
              <LogoCanal canal="enjoei" />
              <p className="flex-1 font-medium">Enjoei</p>
              <span className={selo.info}>Manual</span>
            </li>
            <li className="flex items-center gap-3 py-3">
              <LogoCanal canal="amazon" />
              <p className="flex-1 font-medium">Amazon</p>
              <span className={selo.neutro}>Em breve</span>
            </li>
          </ul>
          {!conectada && (
            <a href="/api/integracoes/mercadolivre/conectar" className={`mt-3 w-full ${botao}`}>
              Conectar Mercado Livre
            </a>
          )}
          {reconectar && (
            <p className="mt-2 text-sm text-suave">Conecte o Mercado Livre de novo.</p>
          )}
        </section>

        <Link
          href="/canais"
          className={`${cartao} flex items-center gap-3 md:hidden`}
        >
          <span className="flex -space-x-2">
            <LogoCanal canal="mercado_livre" />
            <LogoCanal canal="enjoei" />
            <LogoCanal canal="amazon" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">Canais de venda</span>
            <span className="block text-sm text-suave">
              {conectada ? "1 conectado" : "0 conectado"} · 1 manual
            </span>
          </span>
          <IconeSeta className="size-4 text-suave" />
        </Link>
      </div>

      <section className="mt-8">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Peças recentes</h2>
          <Link href="/pecas" className="inline-flex items-center gap-1 text-sm font-semibold text-primaria">
            Ver todas
            <IconeSeta className="size-4" />
          </Link>
        </div>
        {recentes.length === 0 ? (
          <div className={cartao}>
            <p>Nenhuma peça cadastrada ainda.</p>
            <p className="mt-1 text-sm text-suave">Cadastre a primeira peça para acompanhar o estoque.</p>
          </div>
        ) : (
          <PecasTabela pecas={recentes} mobile="painel" />
        )}
      </section>
    </>
  );
}
