// @vitest-environment node
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { precoDaPeca, type PecaCatalogo } from "@/lib/pecas";
import { subirBanco } from "./banco";

const ANA = "aaaaaaaa-0000-4000-8000-000000000001";
const BETO = "bbbbbbbb-0000-4000-8000-000000000002";

let banco: Awaited<ReturnType<typeof subirBanco>>;

beforeAll(async () => {
  banco = await subirBanco();
}, 60_000);
afterAll(() => banco.fechar());

beforeEach(async () => {
  await banco.conferir("delete from auth.users");
  await banco.conferir("insert into auth.users values ($1), ($2)", [ANA, BETO]);
});

type Anuncio = [canal: "mercado_livre" | "enjoei", status: string, preco: number | null];

async function cadastrar(usuario: string, quantidade: number, ...anuncios: Anuncio[]) {
  const [{ id }] = await banco.como<{ id: string }>(usuario,
    "insert into produtos (user_id, titulo, quantidade) values ($1, 'Jaqueta', $2) returning id", [usuario, quantidade]);
  for (const [canal, status, preco] of anuncios) {
    await banco.como(usuario,
      "insert into anuncios (user_id, produto_id, canal, status, preco_centavos) values ($1, $2, $3, $4, $5)",
      [usuario, id, canal, status, preco]);
  }
}

const estoque = (usuario: string) => banco.como(usuario, `
  select pecas::int, valor_centavos::float8 as valor, pecas_com_preco::int as com_preco,
         pecas_sem_preco::int as sem_preco, pecas_pausadas::int as pausadas
    from valor_estoque`);

it.each<[string, number, Anuncio[], object]>([
  ["ativa soma preço × quantidade", 2, [["mercado_livre", "ativo", 10000]],
    { pecas: 2, valor: 20000, com_preco: 1, sem_preco: 0, pausadas: 0 }],
  ["pausada fica de fora", 3, [["mercado_livre", "pausado", 10000]],
    { pecas: 0, valor: 0, com_preco: 0, sem_preco: 0, pausadas: 1 }],
  ["encerrada fica de fora", 1, [["mercado_livre", "encerrado", 10000]],
    { pecas: 0, valor: 0, com_preco: 0, sem_preco: 0, pausadas: 1 }],
  ["pausada sem preço não conta duas vezes", 1, [["enjoei", "pausado", null]],
    { pecas: 0, valor: 0, com_preco: 0, sem_preco: 0, pausadas: 1 }],
  ["pausada no Mercado Livre e ativa no Enjoei vale o preço do Enjoei", 1,
    [["mercado_livre", "pausado", 10000], ["enjoei", "ativo", 8000]],
    { pecas: 1, valor: 8000, com_preco: 1, sem_preco: 0, pausadas: 0 }],
  ["ativa no Enjoei sem preço vale o preço do Mercado Livre", 1,
    [["mercado_livre", "pausado", 10000], ["enjoei", "ativo", null]],
    { pecas: 1, valor: 10000, com_preco: 1, sem_preco: 0, pausadas: 0 }],
  ["ativa nos dois vale o preço do Mercado Livre", 1,
    [["enjoei", "ativo", 8000], ["mercado_livre", "ativo", 10000]],
    { pecas: 1, valor: 10000, com_preco: 1, sem_preco: 0, pausadas: 0 }],
  ["sem anúncio conta em estoque e sem preço", 2, [],
    { pecas: 2, valor: 0, com_preco: 0, sem_preco: 1, pausadas: 0 }],
  ["zerada não conta como pausada nem com preço", 0, [["mercado_livre", "pausado", 10000]],
    { pecas: 0, valor: 0, com_preco: 0, sem_preco: 0, pausadas: 0 }],
  ["zerada sem preço não conta em sem preço", 0, [["enjoei", "pausado", null]],
    { pecas: 0, valor: 0, com_preco: 0, sem_preco: 0, pausadas: 0 }],
  ["R$ 3.000 × 9.999 unidades cabe no total", 9999, [["mercado_livre", "ativo", 300000]],
    { pecas: 9999, valor: 2_999_700_000, com_preco: 1, sem_preco: 0, pausadas: 0 }],
])("peça %s", async (_, quantidade, anuncios, esperado) => {
  await cadastrar(ANA, quantidade, ...anuncios);
  expect(await estoque(ANA)).toEqual([esperado]);
});

it("cada vendedor vê só o próprio estoque", async () => {
  await cadastrar(ANA, 1, ["mercado_livre", "ativo", 10000]);
  await cadastrar(BETO, 5, ["mercado_livre", "pausado", 20000]);

  expect(await estoque(ANA)).toEqual([{ pecas: 1, valor: 10000, com_preco: 1, sem_preco: 0, pausadas: 0 }]);
  expect(await estoque(BETO)).toEqual([{ pecas: 0, valor: 0, com_preco: 0, sem_preco: 0, pausadas: 1 }]);
});

it("a lista de peças mostra o mesmo preço que entra no total", () => {
  const anuncio = (canal: "mercado_livre" | "enjoei", status: string, preco_centavos: number | null) =>
    ({ canal, status, preco_centavos, foto_url: null, atualizado_em: "2026-12-20T12:00:00Z" }) satisfies PecaCatalogo["anuncios"][number];

  expect(precoDaPeca([anuncio("mercado_livre", "pausado", 10000), anuncio("enjoei", "ativo", 8000)])).toBe(8000);
  expect(precoDaPeca([anuncio("mercado_livre", "pausado", 10000), anuncio("enjoei", "ativo", null)])).toBe(10000);
  expect(precoDaPeca([anuncio("enjoei", "ativo", 8000), anuncio("mercado_livre", "ativo", 10000)])).toBe(10000);
});
