import { ArrowLeft, ArrowRight, Box } from "lucide-react";
import Link from "next/link";
import { cartao, linkAcao, subtitulo, textoSuave, titulo } from "@/components/estilos";
import { IdentidadeCanal } from "@/components/identidade-canal";
import { PecaForm } from "@/components/peca-form";
import { criarPeca } from "../actions";

export const metadata = { title: "Nova peça · Pilar" };

export default function NovaPecaPage() {
  return (
    <>
      <Link href="/pecas" className={linkAcao}><ArrowLeft size={17} aria-hidden="true" /> Peças</Link>
      <h1 className={`mt-5 mb-6 ${titulo}`}>Nova peça</h1>
      <div className="grid items-start gap-6 md:grid-cols-[2.06fr_1fr]">
        <PecaForm action={criarPeca} rotulo="Cadastrar peça" nova />
        <aside className={cartao} aria-labelledby="quantidade-titulo">
          <Box size={24} className="text-destaque" aria-hidden="true" />
          <h2 id="quantidade-titulo" className={`mt-4 ${subtitulo}`}>Quantidade em estoque</h2>
          <p className={`mt-3 max-w-[33ch] ${textoSuave}`}>
            Se você tem uma única jaqueta, informe 1 em Quantidade, mesmo que ela esteja à venda em dois canais.
          </p>
          <div className="mt-5 flex items-start gap-3 border-t border-borda pt-5">
            <IdentidadeCanal canal="mercado_livre" />
            <div>
              <p className="text-sm font-bold">Já anunciou no Mercado Livre?</p>
              <Link href="/canais?importar=1" className={`mt-2 ${linkAcao}`}>
                Importar anúncios <ArrowRight size={17} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </aside>
      </div>
    </>
  );
}
