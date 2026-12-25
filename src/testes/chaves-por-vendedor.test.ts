// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { subirBanco } from "./banco";

let banco: Awaited<ReturnType<typeof subirBanco>>;
let ana: string;
let beto: string;

beforeAll(async () => {
  banco = await subirBanco();
}, 30_000);

afterAll(() => banco.fechar());

beforeEach(async () => {
  ana = await banco.criarVendedor();
  beto = await banco.criarVendedor();
});

/** Uma peça anunciada, vendida e com evento, criada pelo próprio vendedor. */
async function montarLoja(vendedor: string) {
  const inserir = async (sql: string, ...params: string[]) =>
    (await banco.como<{ id: string }>(vendedor, `${sql} returning id`, [vendedor, ...params]))[0].id;

  const conta = await inserir("insert into contas_canal (user_id, canal, id_externo) values ($1, 'mercado_livre', '1')");
  const peca = await inserir("insert into produtos (user_id, titulo) values ($1, 'Jaqueta')");
  const anuncio = await inserir("insert into anuncios (user_id, produto_id, conta_id, canal) values ($1, $2, $3, 'mercado_livre')", peca, conta);
  const venda = await inserir("insert into pedidos (user_id, anuncio_id, canal, id_externo, vendido_em) values ($1, $2, 'mercado_livre', gen_random_uuid(), now())", anuncio);
  const evento = await inserir("insert into eventos_sync (user_id, anuncio_id, pedido_id, acao) values ($1, $2, $3, 'pausar')", anuncio, venda);
  return { conta, peca, anuncio, venda, evento };
}

describe("referências entre tabelas", () => {
  it.each([
    ["anuncios.produto_id", "peca", "insert into anuncios (user_id, produto_id, canal) values ($1, $2, 'enjoei') returning id"],
    ["anuncios.conta_id", "conta", "insert into anuncios (user_id, conta_id, canal) values ($1, $2, 'mercado_livre') returning id"],
    ["pedidos.anuncio_id", "anuncio", "insert into pedidos (user_id, anuncio_id, canal, id_externo, vendido_em) values ($1, $2, 'enjoei', gen_random_uuid(), now()) returning id"],
    ["eventos_sync.anuncio_id", "anuncio", "insert into eventos_sync (user_id, anuncio_id, acao) values ($1, $2, 'pausar') returning id"],
    ["eventos_sync.pedido_id", "venda", "insert into eventos_sync (user_id, pedido_id, acao) values ($1, $2, 'pausar') returning id"],
  ] as const)("%s só aceita dados do mesmo vendedor", async (_, alvo, inserir) => {
    const daAna = await montarLoja(ana);
    const doBeto = await montarLoja(beto);

    expect(await banco.como(beto, inserir, [beto, doBeto[alvo]])).toHaveLength(1);
    await expect(banco.como(beto, inserir, [beto, daAna[alvo]])).rejects.toThrow("foreign key constraint");
  });

  it("toda referência e toda chave única inclui o vendedor, também nas próximas migrations", async () => {
    const semVendedor = await banco.conferir(`
      select conrelid::regclass::text as tabela, conname as chave
        from pg_constraint c
       where connamespace = 'public'::regnamespace
         and (contype = 'u' or (contype = 'f' and confrelid <> 'auth.users'::regclass))
         and not exists (
           select 1 from pg_attribute
            where attrelid = conrelid and attnum = any (conkey) and attname = 'user_id'
         )`);

    expect(semVendedor).toEqual([]);
  });
});

describe("número da venda", () => {
  it("pode existir em dois vendedores e não se repete no mesmo", async () => {
    const numero = crypto.randomUUID();
    const registrar = (vendedor: string) => banco.como(vendedor,
      "insert into pedidos (user_id, canal, id_externo, vendido_em) values ($1, 'mercado_livre', $2, now()) returning id",
      [vendedor, numero]);

    expect(await registrar(beto)).toHaveLength(1);
    expect(await registrar(ana)).toHaveLength(1);
    await expect(registrar(ana)).rejects.toThrow("duplicate key");
  });
});

describe("histórico de vendas e eventos", () => {
  it.each([
    ["apagar uma venda", "delete from pedidos"],
    ["mudar o valor de uma venda", "update pedidos set bruto_centavos = 1"],
    ["apagar um evento", "delete from eventos_sync"],
    ["mudar a ação de um evento", "update eventos_sync set acao = 'outra'"],
  ])("o vendedor não consegue %s", async (_, sql) => {
    await montarLoja(ana);

    await expect(banco.como(ana, sql)).rejects.toThrow("permission denied");
  });

  it("o vendedor conclui um evento e troca o anúncio da venda e do evento", async () => {
    const loja = await montarLoja(ana);
    const [{ id: outro }] = await banco.como<{ id: string }>(ana,
      "insert into anuncios (user_id, produto_id, canal) values ($1, $2, 'enjoei') returning id", [ana, loja.peca]);

    expect(await banco.como(ana, "update eventos_sync set status = 'ok', concluido_em = now() returning status"))
      .toEqual([{ status: "ok" }]);
    expect(await banco.como(ana, "update pedidos set anuncio_id = $1 returning anuncio_id", [outro]))
      .toEqual([{ anuncio_id: outro }]);
    expect(await banco.como(ana, "update eventos_sync set anuncio_id = $1 returning anuncio_id", [outro]))
      .toEqual([{ anuncio_id: outro }]);
  });
});

describe("exclusões", () => {
  it("excluir a peça, a conta do canal ou o anúncio preserva a venda e o evento", async () => {
    const loja = await montarLoja(ana);
    const vinculos = async () => (await banco.como(ana, `
      select a.produto_id, a.conta_id, p.anuncio_id as anuncio_da_venda, e.anuncio_id as anuncio_do_evento
        from pedidos p join eventos_sync e on e.pedido_id = p.id left join anuncios a on a.id = $1`, [loja.anuncio]))[0];

    await banco.como(ana, "delete from produtos where id = $1", [loja.peca]);
    await banco.como(ana, "delete from contas_canal where id = $1", [loja.conta]);
    expect(await vinculos()).toEqual({
      produto_id: null, conta_id: null, anuncio_da_venda: loja.anuncio, anuncio_do_evento: loja.anuncio,
    });

    await banco.como(ana, "delete from anuncios where id = $1", [loja.anuncio]);
    expect(await vinculos()).toMatchObject({ anuncio_da_venda: null, anuncio_do_evento: null });
  });

  it("excluir o vendedor leva tudo dele e não toca nos outros", async () => {
    await montarLoja(ana);
    await montarLoja(beto);
    const linhas = async (vendedor: string) => (await banco.conferir<{ total: number }>(`
      select count(*)::int as total from (
        select user_id from contas_canal union all select user_id from produtos union all select user_id from anuncios
        union all select user_id from pedidos union all select user_id from eventos_sync
      ) t where user_id = $1`, [vendedor]))[0].total;

    await banco.conferir("delete from auth.users where id = $1", [ana]);

    expect(await linhas(ana)).toBe(0);
    expect(await linhas(beto)).toBe(5);
  });
});

it("uma venda muda a versão da peça, que a ficha confere antes de salvar", async () => {
  const { peca } = await montarLoja(ana);
  // to_json é o formato em que a API do Supabase entrega a data.
  const [{ versao }] = await banco.como<{ versao: string }>(ana,
    "select to_json(atualizado_em) #>> '{}' as versao from produtos where id = $1", [peca]);
  const salvar = () => banco.como(ana,
    "update produtos set titulo = 'Jaqueta jeans' where id = $1 and atualizado_em = $2 returning id", [peca, versao]);

  expect(await salvar()).toHaveLength(1);
  await banco.como(ana, "select registrar_venda_manual($1, 'enjoei', 8990)", [peca]);
  expect(await salvar()).toHaveLength(0);
});

it("importar do Mercado Livre e vender no Enjoei continuam funcionando", async () => {
  const [{ id: conta }] = await banco.como<{ id: string }>(ana,
    "insert into contas_canal (user_id, canal, id_externo) values ($1, 'mercado_livre', '1') returning id", [ana]);
  const importar = () => banco.como<{ resultado: string }>(ana,
    "select importar_anuncio_mercado_livre($1, 'MLB1', 'https://ml.test/MLB1', 'Jaqueta', 10000, 1, 'ativo') as resultado", [conta]);

  expect(await importar()).toEqual([{ resultado: "criado" }]);
  const [{ produto_id: peca }] = await banco.como<{ produto_id: string }>(ana, "select produto_id from anuncios");
  await banco.como(ana, "insert into anuncios (user_id, produto_id, canal) values ($1, $2, 'enjoei')", [ana, peca]);

  expect(await banco.como(ana, "select registrar_venda_manual($1, 'enjoei', 8990) as restante", [peca])).toEqual([{ restante: 0 }]);
  expect(await banco.como(ana, "select acao, status from eventos_sync")).toEqual([{ acao: "pausar", status: "pendente" }]);
  expect(await importar()).toEqual([{ resultado: "atualizado" }]);
});
