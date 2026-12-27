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
): (url: string) => Promise<Response> {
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

    return Response.json({ error: "not_found" }, { status: 404 });
  };
}
