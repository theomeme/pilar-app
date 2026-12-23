import Link from "next/link";
import { notFound } from "next/navigation";
import { AnunciosVinculados } from "@/components/anuncios-vinculados";
import { ExcluirPeca } from "@/components/excluir-peca";
import { IconeVoltar } from "@/components/icones";
import { PecaForm } from "@/components/peca-form";
import { VendaEnjoei } from "@/components/venda-enjoei";
import { selo, titulo } from "@/components/estilos";
import { precoVendaDaPeca, textoStatusEstoque } from "@/lib/catalogo";
import { centavosParaCampo } from "@/lib/dinheiro";
import { createClient } from "@/lib/supabase/server";
import { atualizarPeca, excluirPeca, venderNoEnjoei } from "../actions";

export const metadata = { title: "Peça · Pilar" };

export default async function PecaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: peca } = await supabase
    .from("produtos")
    .select(
      "id, titulo, sku, quantidade, custo_centavos, anuncios(id, canal, url, status, id_externo, preco_centavos, atualizado_em)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!peca) notFound();

  const enjoei = peca.anuncios?.find((a) => a.canal === "enjoei");
  const preco = precoVendaDaPeca(peca.anuncios);

  return (
    <>
      <Link href="/pecas" className="inline-flex items-center gap-1 text-sm font-medium text-primaria">
        <IconeVoltar className="size-4" />
        Peças
      </Link>
      <div className="mt-3 mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className={titulo}>{peca.titulo}</h1>
          <span className={peca.quantidade > 0 ? selo.sucesso : selo.neutro}>
            <span className={`size-1.5 rounded-full ${peca.quantidade > 0 ? "bg-sucesso" : "bg-suave"}`} />
            {textoStatusEstoque(peca.quantidade)}
          </span>
        </div>
        <ExcluirPeca action={excluirPeca.bind(null, peca.id)} titulo={peca.titulo} />
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(16rem,0.9fr)]">
        <PecaForm
          action={atualizarPeca.bind(null, peca.id)}
          rotulo="Salvar alterações"
          valores={{
            titulo: peca.titulo,
            sku: peca.sku,
            quantidade: peca.quantidade,
            custo: centavosParaCampo(peca.custo_centavos),
            enjoei: enjoei?.url,
          }}
        />
        <aside className="flex flex-col gap-4">
          <AnunciosVinculados anuncios={peca.anuncios} />
          {enjoei && (
            <VendaEnjoei
              action={venderNoEnjoei.bind(null, peca.id)}
              semEstoque={peca.quantidade === 0}
              titulo={peca.titulo}
              sku={peca.sku}
              quantidade={peca.quantidade}
              precoAnunciado={preco}
            />
          )}
        </aside>
      </div>
    </>
  );
}
