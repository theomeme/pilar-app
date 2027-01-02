/** Respostas fixas do modo simulado (ML_MOCK=1 fora de produção). Sem chamada ao Mercado Livre. */

export const CODIGO_SIMULADO = "codigo-simulado";

export const TOKEN_SIMULADO = {
  access_token: "token-acesso-simulado",
  refresh_token: "token-refresh-simulado",
  token_type: "bearer",
  expires_in: 21600,
  scope: "offline_access read write",
  user_id: 1001,
};

export const TOKEN_RENOVADO_SIMULADO = {
  access_token: "token-acesso-simulado-novo",
  refresh_token: "token-refresh-simulado-novo",
  token_type: "bearer",
  expires_in: 21600,
  scope: "offline_access read write",
  user_id: 1001,
};

export const USUARIO_SIMULADO = {
  id: 1001,
  nickname: "VENDEDOR_SIMULADO",
};

/**
 * Anúncios fixos do Preview com ML_MOCK=1.
 * O ativo tem 10 unidades a R$ 100, então essa peça soma R$ 1.000.
 * O pausado entra no catálogo. O encerrado novo não cria peça.
 */
export const ANUNCIOS_SIMULADOS = [
  {
    id: "MLB1001",
    title: "Jaqueta simulada",
    price: 100,
    available_quantity: 10,
    status: "active",
    permalink: "https://produto.mercadolivre.com.br/MLB1001",
  },
  {
    id: "MLB1002",
    title: "Bolsa pausada simulada",
    price: 80,
    available_quantity: 1,
    status: "paused",
    permalink: "https://produto.mercadolivre.com.br/MLB1002",
  },
  {
    id: "MLB1003",
    title: "Camisa encerrada simulada",
    price: 40,
    available_quantity: 1,
    status: "closed",
    permalink: "https://produto.mercadolivre.com.br/MLB1003",
  },
];

/**
 * Uma jaqueta vendida e paga. O número do pedido é o instante da venda em milissegundos, então cada
 * clique em "Simular venda no Mercado Livre" cria um pedido novo.
 */
export const pedidoSimulado = (id: string) => ({
  id,
  status: "paid",
  date_closed: new Date(Number(id)).toISOString(),
  seller: { id: USUARIO_SIMULADO.id },
  order_items: [{ item: { id: "MLB1001" }, quantity: 1, unit_price: 100 }],
});

export const COOKIE_VENDA_SIMULADA = "pilar_venda_simulada";

/** O cookie só vale para o vendedor que pediu a venda anterior. */
export function lerVendaSimulada(valor: string | undefined, userId: string): string | null {
  const [dono, em] = valor?.split(".") ?? [];
  return dono === userId && /^\d+$/.test(em ?? "") ? em : null;
}

export function pedidoSimuladoNoPeriodo(id: string, de: Date, ate: Date | null) {
  const quando = Number(id);
  if (!Number.isFinite(quando) || quando < de.getTime() || (ate && quando >= ate.getTime())) return null;
  return pedidoSimulado(id);
}

// Estado do marketplace simulado. A mesma publicação é visível à importação e ao processador.
const ambiente = globalThis as typeof globalThis & { pausasMlSimuladas?: Set<string> };
const pausados = (ambiente.pausasMlSimuladas ??= new Set<string>());
export function anuncioSimulado(id: string, pausar = false) {
  const item = ANUNCIOS_SIMULADOS.find((anuncio) => anuncio.id === id);
  if (!item) return null;
  if (pausar) pausados.add(id);
  return { ...item, status: pausados.has(id) ? "paused" : item.status, seller_id: USUARIO_SIMULADO.id };
}
