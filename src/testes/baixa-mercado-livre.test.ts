// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { subirBanco } from "./banco";

type Venda = { vendedor?: string; conta?: string; pedido?: string; item?: string; quantidade?: number; em?: string };

let banco: Awaited<ReturnType<typeof subirBanco>>;
let ana: string;
let beto: string;
let contaDaAna: string;

const conectar = async (vendedor: string) => (await banco.como<{ id: string }>(vendedor,
  "insert into contas_canal (user_id, canal, id_externo) values ($1, 'mercado_livre', '1001') returning id", [vendedor]))[0].id;
const ligar = (vendedor: string, vendas = true) => vendas
  ? banco.como(vendedor, "select ligar_baixa_vendas(false)")
  : banco.como(vendedor, "select configurar_sincronizacao(false)");

/** Importa um anúncio do Mercado Livre e devolve a peça criada. */
async function importar(item: string, { quantidade = 1, vendedor = ana, conta = contaDaAna } = {}) {
  await banco.como(vendedor, "select importar_anuncio_mercado_livre($1, $2, null, $2, 10000, $3, 'ativo')", [conta, item, quantidade]);
  return (await banco.como<{ peca: string }>(vendedor, "select produto_id as peca from anuncios where id_externo = $1", [item]))[0].peca;
}

async function vender({ vendedor = ana, conta = contaDaAna, pedido = "200", item = "MLB1", quantidade = 1, em }: Venda = {}) {
  const [{ resultado }] = await banco.comoServidor<{ resultado: string }>(
    "select registrar_venda_mercado_livre($1, $2, $3, $4, $5, $6, $7) as resultado",
    [vendedor, conta, pedido, item, quantidade, quantidade * 10000, em ?? new Date().toISOString()]);
  return resultado;
}
const cancelar = (pedido: string, vendedor = ana) => banco.comoServidor("select marcar_venda_cancelada($1, $2)", [vendedor, pedido]);

const estoque = async (peca: string) =>
  (await banco.conferir<{ quantidade: number }>("select quantidade from produtos where id = $1", [peca]))[0]?.quantidade;
const vendas = (vendedor = ana) => banco.conferir(`
  select id_externo, quantidade, quantidade_baixada, bruto_centavos, cancelado_em is not null as cancelada
    from pedidos where user_id = $1 order by id_externo`, [vendedor]);
const eventos = (vendedor = ana) => banco.conferir<{ acao: string; status: string }>(`
  select a.id_externo as anuncio, a.canal, e.acao, e.status, e.pedido_id is not null as da_venda
    from eventos_sync e join anuncios a on a.id = e.anuncio_id
   where e.user_id = $1 order by e.acao, a.id_externo`, [vendedor]);

// Staging e produção são de antes de 30/10/2026 e ainda liberam função nova para todos os papéis.
describe.each([
  ["banco que libera tudo sozinho", true],
  ["banco que espera o grant", false],
])("baixa das vendas do Mercado Livre, em %s", (_, permissaoAutomatica) => {
  beforeAll(async () => {
    banco = await subirBanco({ permissaoAutomatica });
  }, 60_000);
  afterAll(() => banco.fechar());

  beforeEach(async () => {
    await banco.conferir("delete from auth.users");
    ana = await banco.criarVendedor();
    beto = await banco.criarVendedor();
    contaDaAna = await conectar(ana);
    await ligar(ana);
  });

  it("desconta a quantidade vendida e guarda a venda no histórico", async () => {
    const peca = await importar("MLB1", { quantidade: 5 });

    expect(await vender({ quantidade: 2 })).toBe("baixada");

    expect(await estoque(peca)).toBe(3);
    expect(await vendas()).toEqual([
      { id_externo: "200:MLB1", quantidade: 2, quantidade_baixada: 2, bruto_centavos: 20000, cancelada: false },
    ]);
    expect(await eventos()).toEqual([
      { anuncio: "MLB1", canal: "mercado_livre", acao: "baixar_estoque", status: "ok", da_venda: true },
    ]);
  });

  it("o mesmo item conta uma vez só, com avisos repetidos ou duas execuções ao mesmo tempo", async () => {
    const peca = await importar("MLB1", { quantidade: 5 });

    expect((await Promise.all([vender(), vender(), vender()])).sort()).toEqual(["baixada", "repetida", "repetida"]);
    expect(await vender()).toBe("repetida");

    expect(await estoque(peca)).toBe(4);
    expect(await vendas()).toHaveLength(1);
    expect(await eventos()).toHaveLength(1);
  });

  it("um pedido com dois itens desconta as duas peças, e dois pedidos do mesmo anúncio contam os dois", async () => {
    const jaqueta = await importar("MLB1", { quantidade: 5 });
    const bolsa = await importar("MLB2", { quantidade: 5 });

    await vender({ pedido: "200", item: "MLB1" });
    await vender({ pedido: "200", item: "MLB2" });
    await vender({ pedido: "201", item: "MLB1" });

    expect(await estoque(jaqueta)).toBe(3);
    expect(await estoque(bolsa)).toBe(4);
  });

  it.each([
    ["6 minutos antes da importação já saiu da quantidade importada", "2026-12-25T14:15:00Z", "anterior", 5],
    ["5 minutos antes ainda conta: a importação lê a loja e só depois grava", "2026-12-25T14:16:00Z", "baixada", 4],
    ["depois da importação conta, mesmo antes de o vendedor ligar a baixa", "2026-12-26T09:00:00Z", "baixada", 4],
  ])("venda fechada %s", async (_, em, resultado, sobra) => {
    const peca = await importar("MLB1", { quantidade: 5 });
    await banco.conferir("update anuncios set criado_em = '2026-12-25T14:21:00Z'");

    expect(await vender({ em })).toBe(resultado);
    expect(await estoque(peca)).toBe(sobra);
  });

  it("anúncio que não está no Pilar, ou de peça excluída, não muda nada", async () => {
    const peca = await importar("MLB1");
    await importar("MLB2");
    await banco.como(ana, "delete from produtos where titulo = 'MLB2'");

    expect(await vender({ item: "MLB999" })).toBe("sem_anuncio");
    expect(await vender({ item: "MLB2" })).toBe("sem_anuncio");

    expect(await estoque(peca)).toBe(1);
    expect(await vendas()).toEqual([]);
    expect(await eventos()).toEqual([]);
  });

  it("se falta estoque, vai a zero, guarda quanto descontou e avisa o vendedor", async () => {
    const peca = await importar("MLB1", { quantidade: 2 });

    expect(await vender({ pedido: "200", quantidade: 3 })).toBe("sem_estoque");
    expect(await vender({ pedido: "201" })).toBe("sem_estoque");

    expect(await estoque(peca)).toBe(0);
    expect(await vendas()).toMatchObject([
      { quantidade: 3, quantidade_baixada: 2 },
      { quantidade: 1, quantidade_baixada: 0 },
    ]);
    expect((await eventos()).filter(({ acao }) => acao === "venda_sem_estoque")).toEqual([
      { anuncio: "MLB1", canal: "mercado_livre", acao: "venda_sem_estoque", status: "alerta_manual", da_venda: true },
      { anuncio: "MLB1", canal: "mercado_livre", acao: "venda_sem_estoque", status: "alerta_manual", da_venda: true },
    ]);
  });

  it("a última unidade pede a pausa dos outros anúncios da peça, e não do que vendeu", async () => {
    const peca = await importar("MLB1", { quantidade: 2 });
    await importar("MLB2");
    await banco.como(ana, "update anuncios set produto_id = $1 where id_externo = 'MLB2'", [peca]);
    await banco.como(ana, "insert into anuncios (user_id, produto_id, canal, id_externo) values ($1, $2, 'enjoei', 'link')", [ana, peca]);
    const pausas = async () => (await eventos()).filter(({ acao }) => acao !== "baixar_estoque");

    await vender({ pedido: "200" });
    expect(await pausas()).toEqual([]);

    await vender({ pedido: "201" });
    expect(await pausas()).toEqual([
      { anuncio: "link", canal: "enjoei", acao: "alertar_enjoei", status: "alerta_manual", da_venda: true },
      { anuncio: "MLB2", canal: "mercado_livre", acao: "pausar", status: "pendente", da_venda: true },
    ]);
  });

  it("ligar pela primeira vez só a partir de agora já grava o corte e de onde conferir", async () => {
    const conta = await conectar(beto);
    const peca = await importar("MLB1", { quantidade: 5, vendedor: beto, conta });
    await banco.como(beto, "select ligar_baixa_vendas(true)");

    const [{ desde, conferida }] = await banco.conferir<{ desde: string; conferida: string }>(
      "select vendas_desde::text as desde, vendas_conferidas_em::text as conferida from sincronizacao_conta where user_id = $1", [beto]);
    expect(desde).not.toBeNull();
    expect(conferida).toBe(desde);
    expect(await vender({ vendedor: beto, conta, em: new Date(Date.parse(desde) - 1000).toISOString() })).toBe("antes_do_corte");
    expect(await estoque(peca)).toBe(5);
  });

  it("só a partir de agora ignora a venda anterior ao corte, mesmo sem a folga da importação", async () => {
    const peca = await importar("MLB1", { quantidade: 5 });
    await ligar(ana, false);
    await banco.como(ana, "select ligar_baixa_vendas(true)");
    const [{ desde }] = await banco.conferir<{ desde: string }>("select vendas_desde::text as desde from sincronizacao_conta");

    expect(await vender({ em: new Date(Date.parse(desde) - 1000).toISOString() })).toBe("antes_do_corte");
    expect(await estoque(peca)).toBe(5);
    expect(await vender({ pedido: "201", em: desde })).toBe("baixada");
    expect(await estoque(peca)).toBe(4);
    const [ponto] = await banco.conferir<{ desde: string; conferida: string }>(
      "select vendas_desde::text as desde, vendas_conferidas_em::text as conferida from sincronizacao_conta",
    );
    expect(ponto.conferida).toBe(ponto.desde);
  });

  it("religar mantém o corte e não desconta de novo o que já tinha ficado de fora", async () => {
    const peca = await importar("MLB1", { quantidade: 5 });
    await ligar(ana, false);
    await banco.como(ana, "select ligar_baixa_vendas(true)");
    const [{ desde }] = await banco.conferir<{ desde: string }>("select vendas_desde::text as desde from sincronizacao_conta");
    await ligar(ana, false);
    await banco.como(ana, "select ligar_baixa_vendas(false)");

    expect((await banco.conferir<{ desde: string }>("select vendas_desde::text as desde from sincronizacao_conta"))[0].desde).toBe(desde);
    expect(await vender({ em: new Date(Date.parse(desde) - 1000).toISOString() })).toBe("antes_do_corte");
    expect(await estoque(peca)).toBe(5);
  });

  it("com a baixa já ligada, ligar de novo não move o corte", async () => {
    await ligar(ana, false);
    await banco.como(ana, "select ligar_baixa_vendas(true)");
    const antes = await banco.conferir("select vendas_desde::text as desde, vendas_conferidas_em::text as conferida from sincronizacao_conta");

    await banco.como(ana, "select ligar_baixa_vendas(true)");
    await banco.como(ana, "select ligar_baixa_vendas(false)");

    expect(await banco.conferir("select vendas_desde::text as desde, vendas_conferidas_em::text as conferida from sincronizacao_conta")).toEqual(antes);
  });

  it("religar sem mover o corte continua de onde a conferência parou", async () => {
    await banco.comoServidor("update sincronizacao_conta set vendas_conferidas_em = '2026-12-29T17:05:00Z'");
    await ligar(ana, false);
    await ligar(ana);

    expect(await banco.conferir("select vendas_conferidas_em = '2026-12-29T17:05:00Z' as mantida from sincronizacao_conta"))
      .toEqual([{ mantida: true }]);
  });

  it("só liga com uma das duas escolhas", async () => {
    await ligar(ana, false);
    await expect(banco.como(ana, "select ligar_baixa_vendas(null)")).rejects.toThrow("escolha_invalida");
    await expect(banco.como(ana, "select configurar_sincronizacao(true)")).rejects.toThrow("ligar_pela_escolha");
  });

  it("com a baixa desligada nada muda, e ligar de novo conta o que ficou para trás", async () => {
    const peca = await importar("MLB1", { quantidade: 5 });
    await ligar(ana, false);
    expect(await vender()).toBe("desligada");
    expect(await estoque(peca)).toBe(5);

    await ligar(ana);
    expect(await vender()).toBe("baixada");
    expect(await estoque(peca)).toBe(4);
  });

  it("depois de reconectar a mesma loja, a venda ignorada pelo corte continua de fora", async () => {
    const peca = await importar("MLB1", { quantidade: 5 });
    await ligar(ana, false);
    await banco.como(ana, "select ligar_baixa_vendas(true)");
    const [{ desde }] = await banco.conferir<{ desde: string }>("select vendas_desde::text as desde from sincronizacao_conta");
    expect(await vender({ em: new Date(Date.parse(desde) - 1000).toISOString() })).toBe("antes_do_corte");

    await banco.como(ana, "delete from contas_canal");
    expect(await banco.conferir("select 1 from sincronizacao_conta")).toEqual([]);
    expect(await banco.como(ana, "select vendas_desde::text as desde from ponto_baixa_loja")).toEqual([{ desde }]);

    const conta = await conectar(ana);
    await banco.como(ana, "select ligar_baixa_vendas(false)");

    expect((await banco.conferir<{ desde: string }>("select vendas_desde::text as desde from sincronizacao_conta"))[0].desde).toBe(desde);
    expect(await vender({ conta, em: new Date(Date.parse(desde) - 1000).toISOString() })).toBe("antes_do_corte");
    expect(await estoque(peca)).toBe(5);
  });

  it.each([
    ["trocar de loja e voltar", async () => {
      await banco.como(ana, "update contas_canal set id_externo = '2002'");
      await banco.como(ana, "update contas_canal set id_externo = '1001'");
      return contaDaAna;
    }],
    ["reconectar e ligar a pausa antes da baixa", async () => {
      await banco.como(ana, "delete from contas_canal");
      const conta = await conectar(ana);
      await banco.como(ana, "select configurar_sincronizacao(null, true)");
      return conta;
    }],
  ])("%s não perde o corte desta loja", async (_, caminho) => {
    const peca = await importar("MLB1", { quantidade: 5 });
    await ligar(ana, false);
    await banco.como(ana, "select ligar_baixa_vendas(true)");
    const ponto = "select vendas_desde::text as desde, vendas_conferidas_em::text as conferidas from ";
    const [antes] = await banco.conferir<{ desde: string; conferidas: string }>(`${ponto} sincronizacao_conta`);

    const conta = await caminho();
    await banco.como(ana, "select ligar_baixa_vendas(false)");

    expect(await banco.conferir(`${ponto} sincronizacao_conta`)).toEqual([antes]);
    expect(await banco.conferir(`${ponto} ponto_baixa_loja`)).toEqual([antes]);
    expect(await vender({ conta, em: new Date(Date.parse(antes.desde) - 1000).toISOString() })).toBe("antes_do_corte");
    expect(await estoque(peca)).toBe(5);
  });

  it("outra loja começa do zero e pode descontar a venda que a loja anterior ignorou", async () => {
    const peca = await importar("MLB1", { quantidade: 5 });
    await ligar(ana, false);
    await banco.como(ana, "select ligar_baixa_vendas(true)");
    const [{ desde }] = await banco.conferir<{ desde: string }>("select vendas_desde::text as desde from sincronizacao_conta");
    expect(await vender({ em: new Date(Date.parse(desde) - 1000).toISOString() })).toBe("antes_do_corte");

    await banco.como(ana, "delete from contas_canal");
    const conta = (await banco.como<{ id: string }>(ana,
      "insert into contas_canal (user_id, canal, id_externo) values ($1, 'mercado_livre', '2002') returning id", [ana]))[0].id;
    await banco.como(ana, "select ligar_baixa_vendas(false)");

    expect((await banco.conferir<{ desde: string | null }>("select vendas_desde::text as desde from sincronizacao_conta"))[0].desde).toBeNull();
    expect(await vender({ conta, em: new Date(Date.parse(desde) - 1000).toISOString() })).toBe("baixada");
    expect(await estoque(peca)).toBe(4);
  });

  it("desconectar e conectar de novo não desconta a mesma venda outra vez", async () => {
    const peca = await importar("MLB1", { quantidade: 5 });
    await vender();
    await banco.como(ana, "delete from contas_canal");
    expect(await vender()).toBe("desligada");

    const conta = await conectar(ana);
    await ligar(ana);
    expect(await vender({ conta })).toBe("repetida");
    expect(await vender({ conta, pedido: "201" })).toBe("baixada");
    expect(await estoque(peca)).toBe(4 - 1);
  });

  it.each([
    ["sem quantidade", { quantidade: 0 }],
    ["sem número", { pedido: " " }],
  ])("recusa a venda %s", async (_, venda) => {
    await importar("MLB1");

    await expect(vender(venda)).rejects.toThrow("venda_invalida");
  });

  describe("cancelamento", () => {
    it("avisa uma vez por item, sem devolver o estoque", async () => {
      const jaqueta = await importar("MLB1", { quantidade: 5 });
      const bolsa = await importar("MLB2", { quantidade: 5 });
      await vender({ pedido: "200", item: "MLB1" });
      await vender({ pedido: "200", item: "MLB2" });

      await cancelar("200");
      await cancelar("200");

      expect([await estoque(jaqueta), await estoque(bolsa)]).toEqual([4, 4]);
      expect(await vendas()).toMatchObject([{ cancelada: true }, { cancelada: true }]);
      expect((await eventos()).filter(({ acao }) => acao === "venda_cancelada")).toEqual([
        { anuncio: "MLB1", canal: "mercado_livre", acao: "venda_cancelada", status: "alerta_manual", da_venda: true },
        { anuncio: "MLB2", canal: "mercado_livre", acao: "venda_cancelada", status: "alerta_manual", da_venda: true },
      ]);
    });

    it("não confunde números parecidos, e pedido que nunca contou não avisa", async () => {
      await importar("MLB1", { quantidade: 5 });
      await vender({ pedido: "2001" });

      await cancelar("200");
      await cancelar("999");
      await cancelar("");

      expect(await vendas()).toMatchObject([{ id_externo: "2001:MLB1", cancelada: false }]);
      expect(await eventos()).toHaveLength(1);
    });
  });

  describe("entre vendedores", () => {
    it("dois vendedores com a mesma loja contam a mesma venda, cada um no seu estoque", async () => {
      const contaDoBeto = await conectar(beto);
      await ligar(beto);
      const daAna = await importar("MLB1", { quantidade: 5 });
      const doBeto = await importar("MLB1", { quantidade: 5, vendedor: beto, conta: contaDoBeto });

      expect(await vender()).toBe("baixada");
      expect([await estoque(daAna), await estoque(doBeto)]).toEqual([4, 5]);

      expect(await vender({ vendedor: beto, conta: contaDoBeto })).toBe("baixada");
      expect([await estoque(daAna), await estoque(doBeto)]).toEqual([4, 4]);

      await cancelar("200", beto);
      expect(await vendas(ana)).toMatchObject([{ cancelada: false }]);
      expect(await vendas(beto)).toMatchObject([{ cancelada: true }]);
    });

    it("a venda de um não alcança a conta nem o anúncio do outro", async () => {
      const peca = await importar("MLB1");
      const contaDoBeto = await conectar(beto);
      await ligar(beto);

      expect(await vender({ vendedor: beto })).toBe("desligada");
      expect(await vender({ conta: contaDoBeto })).toBe("desligada");
      expect(await vender({ vendedor: beto, conta: contaDoBeto })).toBe("sem_anuncio");

      expect(await estoque(peca)).toBe(1);
      expect([...await vendas(ana), ...await vendas(beto)]).toEqual([]);
    });

    it("só o servidor registra e cancela vendas", async () => {
      for (const quem of [ana, null]) {
        await expect(banco.como(quem, "select registrar_venda_mercado_livre($1, $2, '200', 'MLB1', 1, 10000, now())", [ana, contaDaAna]))
          .rejects.toThrow("permission denied");
        await expect(banco.como(quem, "select marcar_venda_cancelada($1, '200')", [ana])).rejects.toThrow("permission denied");
      }
    });
  });

  it("Entendi encerra o aviso no histórico, e só o dono dele consegue", async () => {
    await importar("MLB1");
    await vender({ quantidade: 2 });
    const entendi = (quem: string) => banco.como<{ acao: string }>(quem, `
      update eventos_sync set status = 'ok', concluido_em = now()
       where status = 'alerta_manual' and acao in ('venda_sem_estoque', 'venda_cancelada') returning acao`);

    expect(await entendi(beto)).toEqual([]);
    expect(await entendi(ana)).toEqual([{ acao: "venda_sem_estoque" }]);

    expect((await eventos()).map(({ acao, status }) => [acao, status])).toEqual([["baixar_estoque", "ok"], ["venda_sem_estoque", "ok"]]);
  });

  it("reconectar a mesma loja limpa o erro da conferência, e renovar o acesso não", async () => {
    const situacao = () => banco.como(ana, "select vendas_ativas, ultimo_erro from sincronizacao_conta");
    await banco.comoServidor("update sincronizacao_conta set ultimo_erro = 'sem_permissao'");

    await banco.comoServidor("update contas_canal set access_token_cifrado = 'renovado'");
    expect(await situacao()).toEqual([{ vendas_ativas: true, ultimo_erro: "sem_permissao" }]);

    await banco.como(ana, "update contas_canal set id_externo = '1001', access_token_cifrado = 'novo'");
    expect(await situacao()).toEqual([{ vendas_ativas: true, ultimo_erro: null }]);
  });
});

it("se as peças são juntadas enquanto a venda espera, desconta a que ficou", async () => {
  banco = await subirBanco();
  ana = await banco.criarVendedor();
  contaDaAna = await conectar(ana);
  await ligar(ana);
  const sai = await importar("MLB1");
  const [{ id: fica }] = await banco.como<{ id: string }>(ana,
    "insert into produtos (user_id, titulo, quantidade) values ($1, 'Jaqueta', 1) returning id", [ana]);

  // O Postgres em memória tem uma conexão só, e a corrida precisa de duas. Aqui a tabela vira uma
  // view que junta as peças no instante em que a venda vai travar a que sai.
  await banco.conferir("alter table produtos rename to produtos_de_verdade");
  await banco.conferir(`create function juntar_agora(p_id uuid) returns boolean language plpgsql security definer as $$
    begin
      if p_id = '${sai}' then
        update anuncios set produto_id = '${fica}' where produto_id = p_id;
        delete from produtos_de_verdade where id = p_id;
      end if;
      return true;
    end $$`);
  await banco.conferir("create view produtos as select * from produtos_de_verdade where juntar_agora(id)");

  expect(await vender()).toBe("baixada");

  expect(await banco.conferir("select id, quantidade from produtos_de_verdade")).toEqual([{ id: fica, quantidade: 0 }]);
  await banco.fechar();
}, 60_000);
