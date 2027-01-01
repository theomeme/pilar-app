type Objeto = Record<string, unknown>;

export type ItemFalso = {
  id: string;
  title: string;
  price: number;
  available_quantity: number;
  status: string;
  permalink: string;
  thumbnail: string;
  secure_thumbnail: string;
};

export function itemFalso(numero: number, mudancas: Partial<ItemFalso> = {}): ItemFalso {
  const id = `MLB${numero}`;
  return {
    id,
    title: `Peça ${numero}`,
    price: 10,
    available_quantity: 1,
    status: "active",
    permalink: `https://produto.mercadolivre.com.br/${id}`,
    thumbnail: `http://http2.mlstatic.com/D_${id}-I.jpg`,
    secure_thumbnail: `https://http2.mlstatic.com/D_${id}-I.jpg`,
    ...mudancas,
  };
}

export function itensFalsos(quantos: number): ItemFalso[] {
  return Array.from({ length: quantos }, (_, i) => itemFalso(i + 1));
}

export type PedidoFalso = {
  id: number;
  status: string;
  date_closed: string | null;
  date_created: string;
  date_last_updated: string;
  seller: { id: number };
  buyer: { id: number; nickname: string };
  order_items: { item: { id: string; variation_id?: number }; quantity: number; unit_price: number }[];
};

/** Um pedido pago de uma unidade do MLB1, da loja 1001. */
export function pedidoFalso(numero: number, mudancas: Partial<PedidoFalso> = {}): PedidoFalso {
  const fechado = mudancas.date_closed ?? "2026-12-26T12:30:00.000-00:00";
  return {
    id: numero,
    status: "paid",
    date_closed: fechado,
    date_created: fechado,
    date_last_updated: fechado,
    seller: { id: 1001 },
    buyer: { id: 555, nickname: "COMPRADOR_SECRETO" },
    order_items: [{ item: { id: "MLB1" }, quantity: 1, unit_price: 100 }],
    ...mudancas,
  };
}

const horaCheia = (data: string) => Math.floor(Date.parse(data) / 3_600_000);

/** `attributes` vale para a entrada inteira: pedir só `body.id` tira também `id` e `status_code`. */
function filtrar(entrada: Objeto, attributes: string | null): Objeto {
  if (!attributes) return entrada;
  const filtrada: Objeto = {};
  for (const caminho of attributes.split(",")) {
    const [campo, subcampo] = caminho.split(".");
    if (!(campo in entrada)) continue;
    if (!subcampo) {
      filtrada[campo] = entrada[campo];
      continue;
    }
    const origem = entrada[campo] as Objeto;
    const destino = (filtrada[campo] ??= {}) as Objeto;
    if (subcampo in origem) destino[subcampo] = origem[subcampo];
  }
  return filtrada;
}

export function apiFalsa(
  itens: ItemFalso[],
  idsDaBusca: string[] = itens.map((item) => item.id),
  pedidos: PedidoFalso[] = [],
): (url: string | URL) => Promise<Response> {
  const porId = new Map(itens.map((item) => [item.id, item]));

  return async (url) => {
    const { pathname, searchParams } = new URL(url);

    if (/^\/users\/[^/]+\/items\/search$/.test(pathname)) {
      const offset = Number(searchParams.get("offset") ?? 0);
      const limit = Number(searchParams.get("limit") ?? 50);
      if (limit > 100) return Response.json({ error: "bad_request" }, { status: 400 });
      return Response.json({
        results: idsDaBusca.slice(offset, offset + limit),
        paging: { total: idsDaBusca.length, offset, limit },
      });
    }

    if (pathname === "/items/bulk") {
      const ids = (searchParams.get("ids") ?? "").split(",");
      if (ids.length > 20) return Response.json({ error: "bad_request" }, { status: 400 });
      const entradas = ids.map((id) => {
        const item = porId.get(id);
        return item
          ? { id, status_code: 200, body: item }
          : {
              id,
              status_code: 404,
              error: { message: `Item with id ${id} not found`, error: "not_found", status: 404 },
            };
      });
      return Response.json(
        entradas.map((entrada) => filtrar(entrada, searchParams.get("attributes"))),
      );
    }

    if (pathname === "/orders/search") {
      const de = searchParams.get("order.date_last_updated.from");
      const ate = searchParams.get("order.date_last_updated.to");
      const offset = Number(searchParams.get("offset") ?? 0);
      const limit = Number(searchParams.get("limit") ?? 50);
      if (limit > 50) return Response.json({ error: "bad_request" }, { status: 400 });
      // O Mercado Livre ignora os minutos das datas do filtro. Não sabemos se a última hora entra,
      // então aqui ela fica de fora, que é o caso em que uma janela mal feita perderia um pedido.
      const daBusca = pedidos
        .filter((pedido) => String(pedido.seller.id) === searchParams.get("seller"))
        .filter(({ date_last_updated: em }) => !de || horaCheia(em) >= horaCheia(de))
        .filter(({ date_last_updated: em }) => !ate || horaCheia(em) < horaCheia(ate))
        .sort((a, b) => Date.parse(a.date_last_updated) - Date.parse(b.date_last_updated));
      return Response.json({
        results: daBusca.slice(offset, offset + limit),
        paging: { total: daBusca.length, offset, limit },
      });
    }

    const pedido = pedidos.find(({ id }) => pathname === `/orders/${id}`);
    if (pedido) return Response.json(pedido);

    return Response.json({ error: "not_found" }, { status: 404 });
  };
}
