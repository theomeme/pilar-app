import { nomeCanal, nomeStatusAnuncio, type StatusAnuncio } from "@/lib/anuncio";
import { cartao, selo, textoSuave } from "./estilos";
import { LogoCanal } from "./icones";

export type AnuncioVinculado = {
  id: string;
  canal: string;
  status: string;
  id_externo?: string | null;
  url?: string | null;
};

const CORES_STATUS: Record<StatusAnuncio, string> = {
  ativo: selo.sucesso,
  pausado: selo.neutro,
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
    <section className={cartao} aria-labelledby="anuncios-vinculados-titulo">
      <h2 id="anuncios-vinculados-titulo" className="text-lg font-semibold">
        Anúncios vinculados
      </h2>
      {lista.length === 0 ? (
        <p className={`mt-3 ${textoSuave}`}>Sem anúncio</p>
      ) : (
        <ul className="mt-4 divide-y divide-borda">
          {lista.map((anuncio) => (
            <li key={anuncio.id} className="flex items-center gap-3 py-3">
              <LogoCanal canal={anuncio.canal} />
              <div className="min-w-0 flex-1">
                <p className="font-medium">{nomeCanal(anuncio.canal)}</p>
                {anuncio.id_externo && <p className="text-sm text-suave">{anuncio.id_externo}</p>}
                {anuncio.canal === "enjoei" && anuncio.url && (
                  <a
                    href={anuncio.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-sm text-primaria hover:underline"
                  >
                    Abrir anúncio
                  </a>
                )}
              </div>
              <span className={classeStatus(anuncio.status)}>{nomeStatusAnuncio(anuncio.status)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
