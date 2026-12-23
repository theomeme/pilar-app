import { nomeCanal, nomeStatusAnuncio, type StatusAnuncio } from "@/lib/anuncio";
import { cartao, selo, textoSuave } from "./estilos";

export type AnuncioVinculado = {
  id: string;
  canal: string;
  status: string;
};

const CORES_STATUS: Record<StatusAnuncio, string> = {
  ativo: selo.sucesso,
  pausado: selo.aviso,
  encerrado: selo.neutro,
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
                className={classeStatus(anuncio.status)}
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
