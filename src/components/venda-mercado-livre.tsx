import { unidades } from "@/lib/pecas";
import { cartao, subtitulo, textoSuave } from "./estilos";

type Venda = { quantidade: number; vendido_em: string; cancelado_em: string | null };

const dataVenda = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "America/Sao_Paulo" });

/** A última venda que a baixa automática registrou. Sem nenhuma, não ocupa espaço na ficha. */
export function VendaMercadoLivre({ venda, erro }: { venda: Venda | null; erro: boolean }) {
  if (!venda && !erro) return null;

  return (
    <section className={cartao} aria-labelledby="venda-mercado-livre-titulo">
      <h2 id="venda-mercado-livre-titulo" className={subtitulo}>Venda no Mercado Livre</h2>
      {venda ? (
        <p className={`mt-2 ${textoSuave}`}>
          Última venda: {unidades(venda.quantidade)}, em {dataVenda.format(new Date(venda.vendido_em))}.
          {venda.cancelado_em && " Foi cancelada no Mercado Livre."}
        </p>
      ) : (
        <p role="alert" className="mt-2 text-sm text-erro">Não foi possível carregar a venda. Tente novamente.</p>
      )}
    </section>
  );
}
