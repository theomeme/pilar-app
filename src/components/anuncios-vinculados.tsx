import { nomeCanal, nomeStatusAnuncio, porCanal } from "@/lib/anuncio";
import { cartao, linkAcao, selo, subtitulo, textoSuave } from "./estilos";
import type { SituacaoPausa } from "@/lib/pausas";
import { AcoesPausa, AtualizarPausas } from "./acoes-pausa";
import { IdentidadeCanal } from "./identidade-canal";

export type AnuncioVinculado = {
  id: string;
  canal: string;
  status: string;
  url?: string | null;
  id_externo?: string | null;
};

export function AnunciosVinculados({ anuncios, pausas = [], pausaLiberada = false }: {
  anuncios: AnuncioVinculado[] | null | undefined;
  pausas?: SituacaoPausa[] | null;
  pausaLiberada?: boolean;
}) {
  const lista = [...(anuncios ?? [])].sort(porCanal);
  const porAnuncio = new Map(pausas?.map((pausa) => [pausa.anuncio_id, pausa]));

  return (
    <section className={cartao} aria-labelledby="anuncios-vinculados-titulo">
      <h2 id="anuncios-vinculados-titulo" className={subtitulo}>Anúncios vinculados</h2>
      {pausaLiberada && pausas?.some(({ automatica }) => automatica) && <AtualizarPausas />}
      {lista.length === 0 ? (
        <p className={`mt-3 ${textoSuave}`}>Sem anúncio</p>
      ) : (
        <ul className="mt-3 divide-y divide-borda">
          {lista.map((anuncio) => {
            const pausa = porAnuncio.get(anuncio.id);
            const mlb = anuncio.canal === "mercado_livre" && anuncio.id_externo?.match(/^MLB(\d+)$/);
            const url = anuncio.url ?? (mlb ? `https://produto.mercadolivre.com.br/MLB-${mlb[1]}` : null);
            const semStatus = pausas === null && anuncio.canal === "mercado_livre";
            const status = semStatus ? "Status indisponível"
              : pausa?.pendente ? "Pausa pendente" : nomeStatusAnuncio(anuncio.status);
            return (
              <li key={anuncio.id} className="py-3">
                <div className="flex min-h-[60px] items-center gap-3">
                  <IdentidadeCanal canal={anuncio.canal} tamanho={38} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold">{nomeCanal(anuncio.canal)}</p>
                    {anuncio.id_externo && (
                      <p className="break-words text-xs text-suave">{anuncio.id_externo}</p>
                    )}
                    {url && (
                      <a href={url} target="_blank" rel="noreferrer" className={`${linkAcao} text-xs`}>Abrir anúncio</a>
                    )}
                  </div>
                  <span className={!semStatus && !pausa?.pendente && anuncio.status === "ativo" ? selo.sucesso : selo.neutro}>
                    {status}
                  </span>
                </div>
                {pausa && <AcoesPausa pausa={pausa} liberada={pausaLiberada} />}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
