import { nomeCanal, nomeStatusAnuncio, porCanal } from "@/lib/anuncio";
import { cartao, linkAcao, selo, subtitulo, textoSuave } from "./estilos";
import { IdentidadeCanal } from "./identidade-canal";

export type AnuncioVinculado = {
  id: string;
  canal: string;
  status: string;
  url?: string | null;
  id_externo?: string | null;
};

export function AnunciosVinculados({ anuncios }: { anuncios: AnuncioVinculado[] | null | undefined }) {
  const lista = [...(anuncios ?? [])].sort(porCanal);

  return (
    <section className={cartao} aria-labelledby="anuncios-vinculados-titulo">
      <h2 id="anuncios-vinculados-titulo" className={subtitulo}>Anúncios vinculados</h2>
      {lista.length === 0 ? (
        <p className={`mt-3 ${textoSuave}`}>Sem anúncio</p>
      ) : (
        <ul className="mt-3 divide-y divide-borda">
          {lista.map((anuncio) => (
            <li key={anuncio.id} className="flex min-h-[84px] items-center gap-3">
              <IdentidadeCanal canal={anuncio.canal} tamanho={38} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold">{nomeCanal(anuncio.canal)}</p>
                {anuncio.id_externo && (
                  <p className="break-words text-xs text-suave">{anuncio.id_externo}</p>
                )}
                {anuncio.url && (
                  <a href={anuncio.url} target="_blank" rel="noreferrer" className={`${linkAcao} text-xs`}>Abrir anúncio</a>
                )}
              </div>
              <span className={anuncio.status === "ativo" ? selo.sucesso : selo.neutro}>
                {nomeStatusAnuncio(anuncio.status)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
