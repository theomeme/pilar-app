import Link from "next/link";
import { IconePecas, IconeSeta, IconeVoltar, LogoCanal } from "@/components/icones";
import { PecaForm } from "@/components/peca-form";
import { cartao, titulo } from "@/components/estilos";
import { criarPeca } from "../actions";

export const metadata = { title: "Nova peça · Pilar" };

export default function NovaPecaPage() {
  return (
    <>
      <Link href="/pecas" className="inline-flex items-center gap-1 text-sm font-medium text-primaria">
        <IconeVoltar className="size-4" />
        Peças
      </Link>
      <h1 className={`mt-3 mb-6 ${titulo}`}>Nova peça</h1>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(16rem,0.9fr)]">
        <PecaForm action={criarPeca} rotulo="Cadastrar peça" />
        <aside className="flex flex-col gap-4">
          <section className={cartao}>
            <IconePecas className="size-6 text-primaria" />
            <h2 className="mt-3 text-lg font-semibold">Quantidade em estoque</h2>
            <p className="mt-2 text-sm text-suave">
              Se você tem uma única jaqueta, informe 1 em Quantidade, mesmo que ela esteja à venda
              em dois canais.
            </p>
          </section>
          <section className={cartao}>
            <div className="flex items-center gap-2">
              <LogoCanal canal="mercado_livre" />
              <h2 className="font-semibold">Já anunciou no Mercado Livre?</h2>
            </div>
            <Link
              href="/canais"
              className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-primaria"
            >
              Importar anúncios
              <IconeSeta className="size-4" />
            </Link>
          </section>
        </aside>
      </div>
    </>
  );
}
