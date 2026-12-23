import Link from "next/link";
import { reais } from "@/lib/dinheiro";
import {
  canaisDaPeca,
  precoVendaDaPeca,
  textoStatusEstoque,
  textoUnidades,
  type AnuncioCatalogo,
} from "@/lib/catalogo";
import { nomeCanal } from "@/lib/anuncio";
import { selo } from "./estilos";
import { IconeSeta, LogoCanal, MiniaturaPeca } from "./icones";

export type PecaLista = {
  id: string;
  titulo: string;
  sku: string | null;
  quantidade: number;
  custo_centavos: number;
  anuncios: AnuncioCatalogo[] | null;
};

function CanaisPeca({ anuncios }: { anuncios: AnuncioCatalogo[] | null }) {
  const canais = canaisDaPeca(anuncios);
  if (canais.length === 0) return <span className="text-sm text-suave">Sem anúncio</span>;
  return (
    <span className="inline-flex items-center gap-1.5">
      {canais.map((canal) => (
        <LogoCanal key={canal} canal={canal} className="size-6" />
      ))}
      <span className="text-sm text-suave">
        {canais.length === 1 ? nomeCanal(canais[0]) : `${canais.length} canais`}
      </span>
    </span>
  );
}

function SeloEstoque({ quantidade }: { quantidade: number }) {
  return (
    <span className={quantidade > 0 ? selo.sucesso : selo.neutro}>
      <span className={`size-1.5 rounded-full ${quantidade > 0 ? "bg-sucesso" : "bg-suave"}`} />
      {textoStatusEstoque(quantidade)}
    </span>
  );
}

export function PecasTabela({
  pecas,
  mobile = "pecas",
}: {
  pecas: PecaLista[];
  mobile?: "pecas" | "painel";
}) {
  return (
    <>
      <div className="hidden overflow-hidden rounded-2xl border border-borda bg-superficie shadow-cartao md:block">
        <table className="w-full text-left text-sm">
          <thead className="bg-fundo text-suave">
            <tr>
              <th className="px-4 py-3 font-medium">Peça</th>
              <th className="px-4 py-3 font-medium">Canais</th>
              <th className="px-4 py-3 font-medium">Estoque</th>
              <th className="px-4 py-3 font-medium">Custo unitário</th>
              <th className="px-4 py-3 font-medium">Preço de venda</th>
              <th className="px-4 py-3 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borda">
            {pecas.map((peca) => {
              const preco = precoVendaDaPeca(peca.anuncios);
              return (
                <tr key={peca.id} className="hover:bg-fundo">
                  <td className="px-4 py-3">
                    <Link href={`/pecas/${peca.id}`} className="flex items-center gap-3">
                      <MiniaturaPeca />
                      <span>
                        <span className="block font-semibold text-tinta">{peca.titulo}</span>
                        {peca.sku && <span className="block text-xs text-suave">{peca.sku}</span>}
                      </span>
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    <CanaisPeca anuncios={peca.anuncios} />
                  </td>
                  <td className="px-4 py-3 text-suave">{textoUnidades(peca.quantidade)}</td>
                  <td className="px-4 py-3 text-suave">{reais(peca.custo_centavos)}</td>
                  <td className="px-4 py-3 font-semibold">
                    {preco == null ? <span className="font-medium text-aviso">Sem preço</span> : reais(preco)}
                  </td>
                  <td className="px-4 py-3">
                    <SeloEstoque quantidade={peca.quantidade} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ul className="divide-y divide-borda overflow-hidden rounded-2xl border border-borda bg-superficie shadow-cartao md:hidden">
        {pecas.map((peca) => {
          const preco = precoVendaDaPeca(peca.anuncios);
          const precoTexto = preco == null ? "Sem preço" : reais(preco);
          return (
            <li key={peca.id}>
              <Link href={`/pecas/${peca.id}`} className="flex items-center gap-3 p-4">
                <MiniaturaPeca />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{peca.titulo}</span>
                  {mobile === "painel" ? (
                    <span className="mt-0.5 block text-sm text-suave">
                      {peca.quantidade > 0 ? textoUnidades(peca.quantidade) : "Sem estoque"}
                      {" · "}
                      <span className={preco == null ? "font-semibold text-aviso" : "font-semibold text-tinta"}>
                        {precoTexto}
                      </span>
                    </span>
                  ) : (
                    <>
                      {peca.sku && <span className="block text-xs text-suave">{peca.sku}</span>}
                      <span className={`mt-1 block text-sm font-semibold ${preco == null ? "text-aviso" : ""}`}>
                        {precoTexto}
                      </span>
                    </>
                  )}
                </span>
                {mobile === "painel" ? (
                  <IconeSeta className="size-4 shrink-0 text-suave" />
                ) : (
                  <SeloEstoque quantidade={peca.quantidade} />
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
