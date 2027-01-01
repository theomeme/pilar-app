// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MIGRATIONS, subirBanco } from "./banco";

let banco: Awaited<ReturnType<typeof subirBanco>>;
let ana: string;
let beto: string;

const conectar = async (vendedor: string, loja: string) => (await banco.como<{ id: string }>(vendedor,
  "insert into contas_canal (user_id, canal, id_externo) values ($1, 'mercado_livre', $2) returning id",
  [vendedor, loja]))[0].id;

const importar = (vendedor: string, conta: string, item: string) =>
  banco.como(vendedor, "select importar_anuncio_mercado_livre($1, $2, null, $2, 10000, 1, 'ativo')", [conta, item]);

const anuncios = (vendedor: string) => banco.conferir<{
  id_externo: string; conta_id: string | null; loja_id: string | null; produto_id: string | null;
}>(
  `select id_externo, conta_id, loja_id, produto_id
     from anuncios where user_id = $1 and canal = 'mercado_livre' order by id_externo`,
  [vendedor],
);

const ativosDaConta = async (vendedor: string, conta: string) =>
  (await banco.como<{ n: number }>(vendedor,
    "select count(*)::int as n from anuncios where conta_id = $1 and status = 'ativo'", [conta]))[0].n;

describe.each([
  ["banco que libera tudo sozinho", true],
  ["banco que espera o grant", false],
])("religar anúncios ao reconectar o Mercado Livre, em %s", (_, permissaoAutomatica) => {
  beforeAll(async () => {
    banco = await subirBanco({ permissaoAutomatica });
  }, 60_000);
  afterAll(() => banco.fechar());

  beforeEach(async () => {
    await banco.conferir("delete from auth.users");
    ana = await banco.criarVendedor();
    beto = await banco.criarVendedor();
  });

  it("a mesma loja, ao voltar, religa os anúncios e Canais volta a contá-los", async () => {
    const conta = await conectar(ana, "1001");
    await importar(ana, conta, "MLB1");
    await importar(ana, conta, "MLB2");
    expect(await ativosDaConta(ana, conta)).toBe(2);

    await banco.como(ana, "delete from contas_canal where user_id = $1", [ana]);
    expect(await anuncios(ana)).toEqual([
      expect.objectContaining({ id_externo: "MLB1", conta_id: null, loja_id: "1001" }),
      expect.objectContaining({ id_externo: "MLB2", conta_id: null, loja_id: "1001" }),
    ]);

    const nova = await conectar(ana, "1001");
    expect(nova).not.toBe(conta);
    expect(await anuncios(ana)).toEqual([
      expect.objectContaining({ id_externo: "MLB1", conta_id: nova, loja_id: "1001" }),
      expect.objectContaining({ id_externo: "MLB2", conta_id: nova, loja_id: "1001" }),
    ]);
    expect(await ativosDaConta(ana, nova)).toBe(2);
    expect((await anuncios(ana)).every((linha) => linha.produto_id)).toBe(true);
  });

  it("outra loja do mesmo vendedor não herda os anúncios da loja anterior", async () => {
    const conta = await conectar(ana, "1001");
    await importar(ana, conta, "MLB1");
    await banco.como(ana, "delete from contas_canal where user_id = $1", [ana]);

    const outra = await conectar(ana, "2002");
    expect(await anuncios(ana)).toEqual([
      expect.objectContaining({ id_externo: "MLB1", conta_id: null, loja_id: "1001" }),
    ]);
    expect(await ativosDaConta(ana, outra)).toBe(0);
  });

  it("outro vendedor com o mesmo id de loja não leva os anúncios alheios", async () => {
    const contaAna = await conectar(ana, "1001");
    await importar(ana, contaAna, "MLB1");
    await banco.como(ana, "delete from contas_canal where user_id = $1", [ana]);

    const contaBeto = await conectar(beto, "1001");
    await importar(beto, contaBeto, "MLB9");

    expect(await anuncios(ana)).toEqual([
      expect.objectContaining({ id_externo: "MLB1", conta_id: null, loja_id: "1001" }),
    ]);
    expect(await anuncios(beto)).toEqual([
      expect.objectContaining({ id_externo: "MLB9", conta_id: contaBeto, loja_id: "1001" }),
    ]);
  });

  it("anúncio já ligado à conta nova continua nela, sem trocar de peça", async () => {
    const conta = await conectar(ana, "1001");
    await importar(ana, conta, "MLB1");
    const [{ produto_id: peca }] = await anuncios(ana);

    await banco.como(ana, "delete from contas_canal where user_id = $1", [ana]);
    const nova = await conectar(ana, "1001");
    await importar(ana, nova, "MLB1");

    expect(await anuncios(ana)).toEqual([
      expect.objectContaining({ id_externo: "MLB1", conta_id: nova, loja_id: "1001", produto_id: peca }),
    ]);
    expect(await ativosDaConta(ana, nova)).toBe(1);
  });

  it("reconectar sem desconectar mantém os anúncios na mesma conta", async () => {
    const conta = await conectar(ana, "1001");
    await importar(ana, conta, "MLB1");

    await banco.como(ana, "update contas_canal set apelido = 'LOJA', atualizada_em = now() where id = $1", [conta]);

    expect(await anuncios(ana)).toEqual([
      expect.objectContaining({ id_externo: "MLB1", conta_id: conta, loja_id: "1001" }),
    ]);
    expect(await ativosDaConta(ana, conta)).toBe(1);
  });

  it("a importação grava a loja no anúncio novo", async () => {
    const conta = await conectar(ana, "1001");
    await importar(ana, conta, "MLB1");

    expect(await anuncios(ana)).toEqual([
      expect.objectContaining({ id_externo: "MLB1", conta_id: conta, loja_id: "1001" }),
    ]);
  });

  it("trocar A, depois B, depois A solta e religa só os anúncios daquela loja", async () => {
    const contaAna = await conectar(ana, "1001");
    await importar(ana, contaAna, "MLB1");
    const contaBeto = await conectar(beto, "1001");
    await importar(beto, contaBeto, "MLB9");

    expect(await ativosDaConta(ana, contaAna)).toBe(1);
    expect(await anuncios(ana)).toEqual([
      expect.objectContaining({ id_externo: "MLB1", conta_id: contaAna, loja_id: "1001" }),
    ]);
    expect(await anuncios(beto)).toEqual([
      expect.objectContaining({ id_externo: "MLB9", conta_id: contaBeto, loja_id: "1001" }),
    ]);

    await banco.como(ana, "update contas_canal set id_externo = '2002' where user_id = $1", [ana]);
    expect(await anuncios(ana)).toEqual([
      expect.objectContaining({ id_externo: "MLB1", conta_id: null, loja_id: "1001" }),
    ]);
    expect(await ativosDaConta(ana, contaAna)).toBe(0);
    expect(await anuncios(beto)).toEqual([
      expect.objectContaining({ id_externo: "MLB9", conta_id: contaBeto, loja_id: "1001" }),
    ]);

    await importar(ana, contaAna, "MLB2");
    expect(await anuncios(ana)).toEqual([
      expect.objectContaining({ id_externo: "MLB1", conta_id: null, loja_id: "1001" }),
      expect.objectContaining({ id_externo: "MLB2", conta_id: contaAna, loja_id: "2002" }),
    ]);
    expect(await ativosDaConta(ana, contaAna)).toBe(1);

    await banco.como(ana, "update contas_canal set id_externo = '1001' where user_id = $1", [ana]);
    expect(await anuncios(ana)).toEqual([
      expect.objectContaining({ id_externo: "MLB1", conta_id: contaAna, loja_id: "1001" }),
      expect.objectContaining({ id_externo: "MLB2", conta_id: null, loja_id: "2002" }),
    ]);
    expect(await ativosDaConta(ana, contaAna)).toBe(1);
    expect(await anuncios(beto)).toEqual([
      expect.objectContaining({ id_externo: "MLB9", conta_id: contaBeto, loja_id: "1001" }),
    ]);
    expect(await ativosDaConta(beto, contaBeto)).toBe(1);
  });

  it("na troca de loja, anúncio ainda ligado e sem loja herda a loja antiga e se solta", async () => {
    const conta = await conectar(ana, "1001");
    await importar(ana, conta, "MLB1");
    await banco.conferir("update anuncios set loja_id = null where user_id = $1 and id_externo = 'MLB1'", [ana]);

    await banco.como(ana, "update contas_canal set id_externo = '2002' where user_id = $1", [ana]);

    expect(await anuncios(ana)).toEqual([
      expect.objectContaining({ id_externo: "MLB1", conta_id: null, loja_id: "1001" }),
    ]);
    expect(await ativosDaConta(ana, conta)).toBe(0);
  });

  it("o vendedor não chama as funções do gatilho, e o visitante também não", async () => {
    expect(await banco.conferir(`
      select has_function_privilege('authenticated', 'guardar_loja_dos_anuncios()', 'execute') as guarda_vendedor,
             has_function_privilege('anon', 'guardar_loja_dos_anuncios()', 'execute') as guarda_visitante,
             has_function_privilege('authenticated', 'religar_anuncios_da_loja()', 'execute') as religa_vendedor,
             has_function_privilege('anon', 'religar_anuncios_da_loja()', 'execute') as religa_visitante,
             has_function_privilege('authenticated', 'trocar_loja_dos_anuncios()', 'execute') as troca_vendedor,
             has_function_privilege('anon', 'trocar_loja_dos_anuncios()', 'execute') as troca_visitante`))
      .toEqual([{
        guarda_vendedor: false, guarda_visitante: false,
        religa_vendedor: false, religa_visitante: false,
        troca_vendedor: false, troca_visitante: false,
      }]);
  });
});

describe("anúncios que já estavam sem conta antes da 0019", () => {
  let antigo: Awaited<ReturnType<typeof subirBanco>>;

  beforeAll(async () => {
    antigo = await subirBanco({
      permissaoAutomatica: false,
      migrations: MIGRATIONS.filter((nome) => nome < "0019"),
    });
  }, 60_000);
  afterAll(() => antigo.fechar());

  it("a migration preenche a loja do anúncio ainda ligado e não religa o que já estava solto", async () => {
    const vendedor = await antigo.criarVendedor();
    const [{ id: conta }] = await antigo.como<{ id: string }>(vendedor,
      "insert into contas_canal (user_id, canal, id_externo) values ($1, 'mercado_livre', '1001') returning id",
      [vendedor]);
    await antigo.como(vendedor, "select importar_anuncio_mercado_livre($1, 'MLB1', null, 'Jaqueta', 10000, 1, 'ativo')", [conta]);
    await antigo.como(vendedor, "select importar_anuncio_mercado_livre($1, 'MLB2', null, 'Bota', 8000, 1, 'ativo')", [conta]);
    await antigo.conferir("update anuncios set conta_id = null where id_externo = 'MLB2'");

    await antigo.aplicar("0019_religar_anuncios_reconectar.sql");

    expect(await antigo.conferir(
      "select id_externo, loja_id, conta_id is not null as ligado from anuncios where user_id = $1 order by id_externo",
      [vendedor],
    )).toEqual([
      { id_externo: "MLB1", loja_id: "1001", ligado: true },
      { id_externo: "MLB2", loja_id: null, ligado: false },
    ]);

    await antigo.como(vendedor, "delete from contas_canal where user_id = $1", [vendedor]);
    const [{ id: nova }] = await antigo.como<{ id: string }>(vendedor,
      "insert into contas_canal (user_id, canal, id_externo) values ($1, 'mercado_livre', '1001') returning id",
      [vendedor]);

    expect(await antigo.conferir(
      "select id_externo, conta_id, loja_id from anuncios where user_id = $1 order by id_externo",
      [vendedor],
    )).toEqual([
      { id_externo: "MLB1", conta_id: nova, loja_id: "1001" },
      { id_externo: "MLB2", conta_id: null, loja_id: null },
    ]);
  });

  it("rodar a 0019 de novo não falha e não mexe nos vínculos", async () => {
    const antes = await antigo.conferir(
      "select user_id, id_externo, conta_id, loja_id from anuncios order by user_id, id_externo",
    );

    await expect(antigo.aplicar("0019_religar_anuncios_reconectar.sql")).resolves.toBeUndefined();

    expect(await antigo.conferir(
      "select user_id, id_externo, conta_id, loja_id from anuncios order by user_id, id_externo",
    )).toEqual(antes);
    expect(await antigo.conferir(`
      select tgname from pg_trigger
       where tgname in ('contas_canal_guardar_loja', 'contas_canal_religar_anuncios', 'contas_canal_trocar_loja_anuncios')
       order by tgname`))
      .toEqual([
        { tgname: "contas_canal_guardar_loja" },
        { tgname: "contas_canal_religar_anuncios" },
        { tgname: "contas_canal_trocar_loja_anuncios" },
      ]);
  });
});
