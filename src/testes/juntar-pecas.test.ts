// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { subirBanco } from "./banco";

const ANA = "aaaaaaaa-0000-4000-8000-000000000001";
const BETO = "bbbbbbbb-0000-4000-8000-000000000002";
const LINK = "https://www.enjoei.com.br/p/jaqueta";
const OUTRO_LINK = "https://www.enjoei.com.br/p/jaqueta-2";

let banco: Awaited<ReturnType<typeof subirBanco>>;
let conta: string;

beforeAll(async () => {
  banco = await subirBanco();
}, 60_000);
afterAll(() => banco.fechar());

beforeEach(async () => {
  await banco.conferir("delete from auth.users");
  await banco.conferir("insert into auth.users values ($1), ($2)", [ANA, BETO]);
  conta = await conectar(ANA);
});

async function id(usuario: string, sql: string, params: unknown[]) {
  return (await banco.como<{ id: string }>(usuario, sql, params))[0].id;
}
const conectar = (usuario: string) =>
  id(usuario, "insert into contas_canal (user_id, canal, id_externo) values ($1, 'mercado_livre', $2) returning id", [usuario, `ml-${usuario}`]);
const cadastrar = (usuario: string, quantidade = 1) =>
  id(usuario, "insert into produtos (user_id, titulo, sku, quantidade, custo_centavos) values ($1, 'Jaqueta jeans', 'JAQ-1', $2, 3590) returning id", [usuario, quantidade]);
const porNoEnjoei = (usuario: string, peca: string, url = LINK) =>
  id(usuario, "insert into anuncios (user_id, produto_id, canal, url) values ($1, $2, 'enjoei', $3) returning id", [usuario, peca, url]);
const vender = (peca: string) => banco.como(ANA, "select registrar_venda_manual($1, 'enjoei', 9000, 0)", [peca]);

async function importar({ usuario = ANA, contaId = conta, mlb = "MLB1", quantidade = 1, status = "ativo" } = {}) {
  const [{ r }] = await banco.como<{ r: string }>(
    usuario,
    "select importar_anuncio_mercado_livre($1, $2, null, 'Jaqueta Jeans Vintage', 12000, $3, $4::status_anuncio) r",
    [contaId, mlb, quantidade, status],
  );
  return r;
}
const pecaDoAnuncio = async (mlb = "MLB1") =>
  (await banco.conferir<{ produto_id: string }>("select produto_id from anuncios where id_externo = $1", [mlb]))[0].produto_id;

async function juntar(sai: string, fica: string, { estoque = null as number | null, enjoei = false, usuario = ANA as string | null } = {}) {
  const [{ r }] = await banco.como<{ r: number }>(usuario, "select juntar_pecas($1, $2, $3, $4) r", [sai, fica, estoque, enjoei]);
  return r;
}
const pecas = () => banco.conferir("select id, titulo, sku, quantidade, custo_centavos from produtos order by criado_em");
const estoque = async (peca: string) =>
  (await banco.conferir<{ quantidade: number }>("select quantidade from produtos where id = $1", [peca]))[0].quantidade;
const anuncios = (peca: string) =>
  banco.conferir("select canal, id_externo, url, status from anuncios where produto_id = $1 order by canal, url", [peca]);
const eventos = () =>
  banco.conferir("select a.canal, e.acao, e.status from eventos_sync e join anuncios a on a.id = e.anuncio_id order by a.canal");

describe("juntar_pecas: peça cadastrada à mão e importada do Mercado Livre", () => {
  it("deixa uma peça, um estoque e os dois anúncios, com os dados de quem o vendedor cadastrou", async () => {
    const manual = await cadastrar(ANA);
    await porNoEnjoei(ANA, manual);
    await importar({ quantidade: 4 });

    await expect(juntar(await pecaDoAnuncio(), manual)).resolves.toBe(1);

    expect(await pecas()).toEqual([{ id: manual, titulo: "Jaqueta jeans", sku: "JAQ-1", quantidade: 1, custo_centavos: 3590 }]);
    expect(await anuncios(manual)).toEqual([
      { canal: "mercado_livre", id_externo: "MLB1", url: null, status: "ativo" },
      { canal: "enjoei", id_externo: null, url: LINK, status: "ativo" },
    ]);
  });

  it("registra a pausa pendente do Mercado Livre quando a peça vende no Enjoei", async () => {
    const manual = await cadastrar(ANA);
    await porNoEnjoei(ANA, manual);
    await importar();
    await juntar(await pecaDoAnuncio(), manual);

    await vender(manual);

    expect(await estoque(manual)).toBe(0);
    expect(await eventos()).toEqual([{ canal: "mercado_livre", acao: "pausar", status: "pendente" }]);
  });

  it("não recria a duplicata nem muda o estoque quando o anúncio é importado de novo", async () => {
    const manual = await cadastrar(ANA);
    await importar();
    await juntar(await pecaDoAnuncio(), manual);

    await expect(importar({ quantidade: 7 })).resolves.toBe("atualizado");

    expect(await pecas()).toHaveLength(1);
    expect(await estoque(manual)).toBe(1);
    expect(await pecaDoAnuncio()).toBe(manual);
  });
});

describe("juntar_pecas: peça que já foi vendida", () => {
  it("não devolve estoque sem o vendedor dizer quantas unidades restam", async () => {
    const manual = await cadastrar(ANA);
    await importar({ quantidade: 0 });
    const importada = await pecaDoAnuncio();

    await expect(juntar(importada, manual)).rejects.toThrow("confirmar_estoque");
    expect(await pecas()).toHaveLength(2);
    expect(await pecaDoAnuncio()).toBe(importada);

    await expect(juntar(importada, manual, { estoque: 1 })).resolves.toBe(1);
  });

  it("pergunta também quando a venda está registrada e o estoque voltou a ser maior que zero", async () => {
    const manual = await cadastrar(ANA);
    await importar({ quantidade: 2 });
    const importada = await pecaDoAnuncio();
    await porNoEnjoei(ANA, importada);
    await vender(importada);

    await expect(juntar(importada, manual)).rejects.toThrow("confirmar_estoque");
  });

  it("zera a peça e pede a pausa de cada anúncio ativo quando não resta nenhuma", async () => {
    const manual = await cadastrar(ANA);
    await porNoEnjoei(ANA, manual);
    await importar({ quantidade: 0 });

    await expect(juntar(await pecaDoAnuncio(), manual, { estoque: 0 })).resolves.toBe(0);

    expect(await eventos()).toEqual([
      { canal: "mercado_livre", acao: "pausar", status: "pendente" },
      { canal: "enjoei", acao: "alertar_enjoei", status: "alerta_manual" },
    ]);
  });

  it("mantém zerada a peça vendida e pede a pausa do anúncio que chega ativo", async () => {
    const manual = await cadastrar(ANA);
    await porNoEnjoei(ANA, manual);
    await vender(manual);
    await importar();

    await expect(juntar(await pecaDoAnuncio(), manual)).resolves.toBe(0);

    expect(await estoque(manual)).toBe(0);
    expect(await eventos()).toEqual([{ canal: "mercado_livre", acao: "pausar", status: "pendente" }]);
  });

  it("nunca aumenta o estoque, mesmo que a peça venda enquanto o vendedor responde", async () => {
    const manual = await cadastrar(ANA);
    await porNoEnjoei(ANA, manual);
    await importar({ quantidade: 0 });
    await vender(manual);

    await expect(juntar(await pecaDoAnuncio(), manual, { estoque: 1 })).resolves.toBe(0);
  });

  it("encerra a pendência do vínculo antigo e mantém uma aberta na peça que fica", async () => {
    const manual = await cadastrar(ANA);
    await importar();
    const importada = await pecaDoAnuncio();
    await porNoEnjoei(ANA, importada);
    await vender(importada);

    await juntar(importada, manual, { estoque: 0 });

    expect(await eventos()).toHaveLength(2);
    expect(await eventos()).toEqual(expect.arrayContaining([
      { canal: "mercado_livre", acao: "pausar", status: "ok" },
      { canal: "mercado_livre", acao: "pausar", status: "pendente" },
    ]));
  });
});

describe("juntar_pecas: as duas peças com link do Enjoei", () => {
  it("para até o vendedor confirmar que o outro anúncio saiu do ar", async () => {
    const manual = await cadastrar(ANA);
    await porNoEnjoei(ANA, manual);
    await importar();
    const importada = await pecaDoAnuncio();
    await porNoEnjoei(ANA, importada, OUTRO_LINK);

    await expect(juntar(importada, manual)).rejects.toThrow("confirmar_enjoei");
    expect(await pecas()).toHaveLength(2);

    await juntar(importada, manual, { enjoei: true });
    expect(await anuncios(manual)).toMatchObject([{ canal: "mercado_livre" }, { canal: "enjoei", url: LINK }]);
  });

  it("não pergunta nada quando o link é o mesmo", async () => {
    const manual = await cadastrar(ANA);
    await porNoEnjoei(ANA, manual);
    await importar();
    await porNoEnjoei(ANA, await pecaDoAnuncio());

    await juntar(await pecaDoAnuncio(), manual);

    expect(await anuncios(manual)).toHaveLength(2);
  });

  it("leva o link do Enjoei quando só a peça que sai tem um", async () => {
    const manual = await cadastrar(ANA);
    await importar();
    await porNoEnjoei(ANA, await pecaDoAnuncio());

    await juntar(await pecaDoAnuncio(), manual);

    expect(await anuncios(manual)).toMatchObject([{ canal: "mercado_livre" }, { canal: "enjoei", url: LINK }]);
  });

  it("preserva as vendas das duas peças, ligadas ao anúncio que fica", async () => {
    const manual = await cadastrar(ANA, 2);
    const enjoei = await porNoEnjoei(ANA, manual);
    await vender(manual);
    await importar();
    const importada = await pecaDoAnuncio();
    await porNoEnjoei(ANA, importada, OUTRO_LINK);
    await vender(importada);

    await juntar(importada, manual, { estoque: 1, enjoei: true });

    expect(await banco.conferir("select anuncio_id, bruto_centavos from pedidos")).toEqual([
      { anuncio_id: enjoei, bruto_centavos: 9000 },
      { anuncio_id: enjoei, bruto_centavos: 9000 },
    ]);
  });
});

describe("juntar_pecas: cada vendedor só junta o que é dele", () => {
  it("recusa a peça de outro vendedor nos dois lados e não muda nada", async () => {
    const daAna = await cadastrar(ANA);
    const doBeto = await cadastrar(BETO);
    await importar({ usuario: BETO, contaId: await conectar(BETO), mlb: "MLB-BETO" });
    const antes = await pecas();

    for (const [sai, fica] of [[daAna, doBeto], [doBeto, daAna]]) {
      await expect(juntar(sai, fica, { usuario: BETO, estoque: 1, enjoei: true })).rejects.toThrow("peca_nao_encontrada");
    }

    expect(await pecas()).toEqual(antes);
    expect(await pecaDoAnuncio("MLB-BETO")).not.toBe(daAna);
  });

  it("recusa visitante, a mesma peça duas vezes e estoque negativo", async () => {
    const peca = await cadastrar(ANA);
    const outra = await cadastrar(ANA);

    await expect(juntar(peca, outra, { usuario: null })).rejects.toThrow("permission denied");
    await expect(juntar(peca, peca)).rejects.toThrow("mesma_peca");
    await expect(juntar(peca, outra, { estoque: -1 })).rejects.toThrow("estoque_invalido");
    expect(await pecas()).toHaveLength(2);
  });
});
