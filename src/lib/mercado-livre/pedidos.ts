import { precoMlParaCentavos, URL_API_ML } from "./anuncios";
import { pedidoSimulado, pedidoSimuladoNoPeriodo } from "./mock";
import { ErroMercadoLivre, modoSimulado } from "./oauth";

const TEMPO_LIMITE_MS = 10_000;
const PEDIDOS_POR_PAGINA = 50;
const PEDIDOS_REPETIDOS = 10;

export type ItemVendido = { itemId: string; quantidade: number; brutoCentavos: number };

/** O que o Pilar usa de um pedido. A resposta traz os dados do comprador, e eles não passam daqui. */
export type PedidoMl = { id: string; vendedorId: string } & (
  | { situacao: "pago"; fechadoEm: string; itens: ItemVendido[] }
  | { situacao: "cancelado" | "outra" }
);

// Com devolução parcial, a venda aconteceu e a peça saiu do estoque.
const PAGOS = ["paid", "partially_refunded"];

const objeto = (valor: unknown) => (valor && typeof valor === "object" ? (valor as Record<string, unknown>) : {});

function numero(valor: unknown): string | null {
  const texto = typeof valor === "number" || typeof valor === "string" ? String(valor) : "";
  return /^\d+$/.test(texto) ? texto : null;
}

/** Cada variação vem em uma linha. Elas contam juntas, porque o Pilar guarda um anúncio por MLB. */
function lerItens(linhas: unknown): ItemVendido[] | null {
  if (!Array.isArray(linhas) || linhas.length === 0) return null;

  const itens = new Map<string, ItemVendido>();
  for (const linha of linhas.map(objeto)) {
    const itemId = objeto(linha.item).id;
    const quantidade = linha.quantity;
    if (typeof itemId !== "string" || !itemId) return null;
    if (typeof quantidade !== "number" || !Number.isInteger(quantidade) || quantidade < 1) return null;

    const item = itens.get(itemId) ?? { itemId, quantidade: 0, brutoCentavos: 0 };
    item.quantidade += quantidade;
    item.brutoCentavos += (precoMlParaCentavos(linha.unit_price) ?? 0) * quantidade;
    itens.set(itemId, item);
  }
  return [...itens.values()];
}

/** Null quer dizer que falta algo de que a baixa precisa. */
function lerPedido(corpo: unknown): PedidoMl | null {
  const { id: numeroDoPedido, seller, status, date_closed, date_created, order_items } = objeto(corpo);
  const id = numero(numeroDoPedido);
  const vendedorId = numero(objeto(seller).id);
  if (!id || !vendedorId || typeof status !== "string") return null;
  if (!PAGOS.includes(status)) return { id, vendedorId, situacao: status === "cancelled" ? "cancelado" : "outra" };

  // date_closed é quando o Mercado Livre tira o item do estoque dele. Sem ela, vale a criação:
  // um pedido pago sem data travaria a conferência da conta.
  const quando = typeof date_closed === "string" ? date_closed : typeof date_created === "string" ? date_created : null;
  const fechadoEm = quando ? new Date(quando) : null;
  const itens = lerItens(order_items);
  if (!fechadoEm || Number.isNaN(fechadoEm.getTime()) || !itens) return null;
  return { id, vendedorId, situacao: "pago", fechadoEm: fechadoEm.toISOString(), itens };
}

async function consultar(url: URL, accessToken: string): Promise<unknown> {
  let status: number;
  try {
    const resposta = await fetch(url, {
      headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" },
      signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
    });
    // 206 é um pedido completo para o Pilar: o que falta é de entrega ou de pagamento.
    if (resposta.ok) return await resposta.json();
    status = resposta.status;
  } catch {
    throw new ErroMercadoLivre("temporario");
  }

  if (status === 401) throw new ErroMercadoLivre("reconectar");
  // Falta a permissão "Vendas e envios" no aplicativo, ou o vendedor conectou antes de ela existir.
  if (status === 403) throw new ErroMercadoLivre("sem_permissao");
  throw new ErroMercadoLivre(status === 429 || status >= 500 ? "temporario" : "falha");
}

export async function buscarPedido(id: string, accessToken: string): Promise<PedidoMl> {
  const corpo = modoSimulado()
    ? pedidoSimulado(id)
    : await consultar(new URL(`${URL_API_ML}/orders/${encodeURIComponent(id)}`), accessToken);
  const pedido = lerPedido(corpo);
  if (!pedido) throw new ErroMercadoLivre("pedido_ilegivel");
  return pedido;
}

/**
 * Pedidos da loja que mudaram entre `de` e `ate`, ou até agora se `ate` for null. O pedido que não
 * der para ler vem como null, para quem chama decidir o que fazer sem perder os outros.
 *
 * O Mercado Livre ignora os minutos das duas datas, então passe horas cheias. Um pedido pode vir
 * repetido.
 */
export async function listarPedidosAtualizados(
  vendedorId: string,
  de: Date,
  ate: Date | null,
  accessToken: string,
  vendaSimuladaEm?: string | null,
): Promise<(PedidoMl | null)[]> {
  // A loja simulada só tem a venda anterior que a conferência recebeu do cookie do vendedor.
  if (modoSimulado()) {
    const corpo = vendaSimuladaEm ? pedidoSimuladoNoPeriodo(vendaSimuladaEm, de, ate) : null;
    return corpo ? [lerPedido(corpo)] : [];
  }

  const url = new URL(`${URL_API_ML}/orders/search`);
  url.searchParams.set("seller", vendedorId);
  url.searchParams.set("order.date_last_updated.from", dataMl(de));
  if (ate) url.searchParams.set("order.date_last_updated.to", dataMl(ate));
  url.searchParams.set("sort", "date_asc");
  url.searchParams.set("limit", String(PEDIDOS_POR_PAGINA));

  const pedidos: (PedidoMl | null)[] = [];
  let offset = 0;
  for (;;) {
    url.searchParams.set("offset", String(offset));
    const { results, paging } = objeto(await consultar(url, accessToken));
    const { total } = objeto(paging);
    if (!Array.isArray(results) || typeof total !== "number") throw new ErroMercadoLivre("falha");

    for (const corpo of results) {
      const pedido = lerPedido(corpo);
      // A conferência não passa dele. Sem o número no log, ninguém saberia qual pedido olhar.
      if (!pedido) console.error(`Mercado Livre: pedido ${numero(objeto(corpo).id) ?? "sem número"} ilegível.`);
      pedidos.push(pedido);
    }
    if (results.length === 0 || offset + results.length >= total) return pedidos;
    // Um pedido que muda durante a leitura sai da janela, e os seguintes andam uma posição para
    // trás. A página nova repete o fim da anterior para nenhum cair no vão entre as duas.
    offset += Math.max(1, results.length - PEDIDOS_REPETIDOS);
  }
}

/** Com `-00:00` no lugar de `Z`, como nos exemplos do Mercado Livre. */
const dataMl = (data: Date) => data.toISOString().replace("Z", "-00:00");
