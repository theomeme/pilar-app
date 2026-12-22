import { nomeCanal, nomeStatusAnuncio, type StatusAnuncio } from "@/lib/anuncio";
import { cartao, textoSuave } from "./estilos";

export type AnuncioVinculado = {
  id: string;
  canal: string;
  status: string;
};

const CORES_STATUS: Record<StatusAnuncio, string> = {
  ativo: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  pausado: "bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  encerrado: "bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300",
};

function classeStatus(status: string): string {
  if (status === "ativo" || status === "pausado" || status === "encerrado") {
    return CORES_STATUS[status];
  }
  return CORES_STATUS.encerrado;
}

export function AnunciosVinculados({ anuncios }: { anuncios: AnuncioVinculado[] | null | undefined }) {
  const lista = anuncios ?? [];

  return (
    <section className={`mt-8 ${cartao}`} aria-labelledby="anuncios-vinculados-titulo">
      <h2 id="anuncios-vinculados-titulo" className="font-semibold">
        Anúncios
      </h2>
      {lista.length === 0 ? (
        <p className={`mt-2 ${textoSuave}`}>Sem anúncio</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-2">
          {lista.map((anuncio) => (
            <li key={anuncio.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>{nomeCanal(anuncio.canal)}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-sm ${classeStatus(anuncio.status)}`}
              >
                {nomeStatusAnuncio(anuncio.status)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
