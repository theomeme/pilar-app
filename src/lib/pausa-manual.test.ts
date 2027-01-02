// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { subirBanco } from "@/testes/banco";

type Evento = { acao: string; status: string; concluido: boolean };

let banco: Awaited<ReturnType<typeof subirBanco>>;
let ana: string;
let beto: string;
let conta: string;
let peca: string;
let anuncio: string;

beforeAll(async () => {
  banco = await subirBanco();
}, 30_000);

afterAll(() => banco.fechar());

async function importar(status = "ativo") {
  const bruto = { ativo: "active", pausado: "paused", encerrado: "closed" }[status];
  await banco.como(ana, `select importar_anuncio_mercado_livre(
    $1, 'MLB1', 'https://ml.test/MLB1', 'Jaqueta', 10000, 1, $2, null, $3, clock_timestamp(), '1'
  )`, [conta, status, bruto]);
}

const vender = () => banco.como(ana, "select registrar_venda_manual($1, 'enjoei', 8990)", [peca]);
const confirmar = (vendedor: string | null, id = anuncio) =>
  banco.como(vendedor, "select confirmar_pausa_manual($1)", [id]);

// Mesma regra de buscarPausasPendentes.
const pendentes = (vendedor: string) => banco.como<{ id: string; url: string }>(vendedor, `
  select a.id, a.url from produtos p join anuncios a on a.produto_id = p.id
   where p.quantidade = 0 and a.status = 'ativo'`);

const statusAnuncio = async () =>
  (await banco.conferir<{ status: string }>("select status from anuncios where id = $1", [anuncio]))[0].status;

const eventos = () => banco.conferir<Evento>(`
  select acao, status, concluido_em is not null as concluido
    from eventos_sync where anuncio_id = $1 order by criado_em`, [anuncio]);

describe("pausa manual depois da venda", () => {
  beforeEach(async () => {
    ana = await banco.criarVendedor();
    beto = await banco.criarVendedor();
    [{ id: conta }] = await banco.como<{ id: string }>(ana,
      "insert into contas_canal (user_id, canal, id_externo) values ($1, 'mercado_livre', '1') returning id", [ana]);
    await importar();
    [{ id: anuncio, produto_id: peca }] = await banco.como<{ id: string; produto_id: string }>(ana,
      "select id, produto_id from anuncios");
    await banco.como(ana,
      "insert into anuncios (user_id, produto_id, canal, url) values ($1, $2, 'enjoei', 'https://enjoei.test/1')", [ana, peca]);
  });

  it("vender a última unidade no Enjoei deixa só o anúncio do Mercado Livre pendente", async () => {
    expect(await pendentes(ana)).toEqual([]);

    await vender();

    expect(await pendentes(ana)).toEqual([{ id: anuncio, url: "https://ml.test/MLB1" }]);
    expect(await eventos()).toEqual([{ acao: "pausar", status: "pendente", concluido: false }]);
  });

  it("não cria pendência enquanto ainda houver estoque", async () => {
    await banco.como(ana, "update produtos set quantidade = 2 where id = $1", [peca]);
    await vender();

    expect(await pendentes(ana)).toEqual([]);
  });

  it("confirmar pausa o anúncio, conclui o evento e tira a pendência", async () => {
    await vender();
    await confirmar(ana);

    expect(await pendentes(ana)).toEqual([]);
    expect(await statusAnuncio()).toBe("pausado");
    expect(await eventos()).toEqual([{ acao: "pausar", status: "ok", concluido: true }]);
  });

  it("confirmar de novo não muda nada nem cria outro evento", async () => {
    await vender();
    await confirmar(ana);
    await confirmar(ana);

    expect(await statusAnuncio()).toBe("pausado");
    expect(await eventos()).toHaveLength(1);
  });

  it("outro vendedor e visitante não confirmam", async () => {
    await vender();

    await expect(confirmar(beto)).rejects.toThrow("anuncio_indisponivel");
    await expect(confirmar(null)).rejects.toThrow("permission denied");
    expect(await pendentes(beto)).toEqual([]);
    expect(await statusAnuncio()).toBe("ativo");
    expect(await eventos()).toEqual([{ acao: "pausar", status: "pendente", concluido: false }]);
  });

  it("o aviso volta se a reimportação achar o anúncio ativo, e a nova pausa fica no log", async () => {
    await vender();
    await confirmar(ana);
    await importar("ativo");
    expect((await pendentes(ana)).map(({ id }) => id)).toEqual([anuncio]);

    await confirmar(ana);

    expect(await pendentes(ana)).toEqual([]);
    expect(await eventos()).toEqual([
      { acao: "pausar", status: "ok", concluido: true },
      { acao: "pausar", status: "ok", concluido: true },
    ]);
  });

  it("anúncio encerrado no canal continua encerrado", async () => {
    await vender();
    await importar("encerrado");
    await confirmar(ana);

    expect(await statusAnuncio()).toBe("encerrado");
    expect(await eventos()).toEqual([{ acao: "pausar", status: "ok", concluido: true }]);
  });

  it("vender em outro canal conclui o alerta do Enjoei ao confirmar", async () => {
    await banco.como(ana, "select registrar_venda_manual($1, 'mercado_livre', 8990)", [peca]);
    const [enjoei] = await pendentes(ana);
    expect(enjoei.url).toBe("https://enjoei.test/1");

    await confirmar(ana, enjoei.id);

    expect(await pendentes(ana)).toEqual([]);
    expect(await banco.conferir("select acao, status from eventos_sync where anuncio_id = $1", [enjoei.id]))
      .toEqual([{ acao: "alertar_enjoei", status: "ok" }]);
  });

  it("preserva autoria, vínculo, tentativas e erro dos eventos", async () => {
    await vender();
    const resto = "select id, user_id, pedido_id, anuncio_id, acao, tentativas, erro, criado_em from eventos_sync where anuncio_id = $1";
    const antes = await banco.conferir(resto, [anuncio]);
    await confirmar(ana);

    expect(await banco.conferir(resto, [anuncio])).toEqual(antes);
  });
});
