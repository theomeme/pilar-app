// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { MIGRATIONS, subirBanco } from "./banco";

type Banco = Awaited<ReturnType<typeof subirBanco>>;

const BASE = "0016_base_sincronizacao.sql";

let banco: Banco;
let ana: string;
let beto: string;

async function id(vendedor: string, sql: string, params: unknown[]) {
  return (await banco.como<{ id: string }>(vendedor, `${sql} returning id`, params))[0].id;
}
const conectar = (vendedor: string, loja = `loja-${vendedor}`) =>
  id(vendedor, "insert into contas_canal (user_id, canal, id_externo) values ($1, 'mercado_livre', $2)", [vendedor, loja]);
const configurar = async (vendedor: string | null, { vendas = null, pausa = null }: { vendas?: boolean | null; pausa?: boolean | null }) => {
  if (vendas) await banco.como(vendedor, "select ligar_baixa_vendas(false)");
  if (vendas === false || pausa !== null) {
    await banco.como(vendedor, "select configurar_sincronizacao($1, $2)", [vendas === false ? false : null, pausa]);
  }
};

async function comVendedores() {
  await banco.conferir("delete from auth.users");
  ana = await banco.criarVendedor();
  beto = await banco.criarVendedor();
}

// Staging e produção são de antes de 30/10/2026 e ainda liberam tabela nova para todos os papéis.
describe.each([
  ["banco que libera tabela nova sozinho", true],
  ["banco que espera o grant", false],
])("quem mexe na sincronização, em %s", (_, permissaoAutomatica) => {
  let conta: string;

  beforeAll(async () => {
    banco = await subirBanco({ permissaoAutomatica });
  }, 60_000);
  afterAll(() => banco.fechar());

  beforeEach(async () => {
    await comVendedores();
    conta = await conectar(ana);
  });

  const opcoes = (vendedor = ana) => banco.como(vendedor, "select vendas_ativas, pausa_ativa from sincronizacao_conta");
  const pausaDesde = async () =>
    (await banco.conferir<{ desde: string | null }>("select pausa_desde::text as desde from sincronizacao_conta"))[0].desde;

  it("cada opção liga e desliga sem mexer na outra", async () => {
    expect(await opcoes()).toEqual([]);

    await configurar(ana, { vendas: true });
    expect(await opcoes()).toEqual([{ vendas_ativas: true, pausa_ativa: false }]);

    await configurar(ana, { pausa: true });
    expect(await opcoes()).toEqual([{ vendas_ativas: true, pausa_ativa: true }]);

    await configurar(ana, { vendas: false });
    expect(await opcoes()).toEqual([{ vendas_ativas: false, pausa_ativa: true }]);
  });

  it("a pausa vale desde que foi ligada: salvar de novo mantém a data, desligar e ligar renova", async () => {
    await configurar(ana, { vendas: true });
    expect(await pausaDesde()).toBeNull();

    await configurar(ana, { pausa: true });
    const ligada = await pausaDesde();
    expect(ligada).not.toBeNull();

    await configurar(ana, { pausa: true });
    await configurar(ana, { vendas: false });
    expect(await pausaDesde()).toBe(ligada);

    await configurar(ana, { pausa: false });
    await configurar(ana, { pausa: true });
    expect(await pausaDesde()).not.toBe(ligada);
  });

  it("exige login e conta do Mercado Livre conectada", async () => {
    await expect(configurar(null, { vendas: true })).rejects.toThrow("permission denied");
    await expect(configurar(beto, { vendas: true })).rejects.toThrow("conta_nao_encontrada");
  });

  it("o vendedor não vê a do outro e não grava direto na tabela", async () => {
    await configurar(ana, { vendas: true });

    expect(await opcoes(beto)).toEqual([]);
    for (const sql of [
      "update sincronizacao_conta set vendas_conferidas_em = now()",
      "delete from sincronizacao_conta",
      `insert into sincronizacao_conta (conta_id, user_id) values ('${conta}', '${ana}')`,
    ]) {
      await expect(banco.como(ana, sql), sql).rejects.toThrow("permission denied");
    }
  });

  describe("a loja conectada", () => {
    const conferidaEm = async () =>
      (await banco.conferir<{ em: Date | null }>("select vendas_conferidas_em as em from sincronizacao_conta"))[0].em;

    beforeEach(async () => {
      await configurar(ana, { vendas: true, pausa: true });
      await banco.comoServidor("update sincronizacao_conta set vendas_conferidas_em = now(), vendas_desde = now(), ultimo_erro = 'sem_permissao'");
    });

    it("reconectar a mesma loja mantém as opções", async () => {
      await banco.como(ana, "update contas_canal set id_externo = id_externo, access_token_cifrado = 'novo'");

      expect(await opcoes()).toEqual([{ vendas_ativas: true, pausa_ativa: true }]);
      expect(await conferidaEm()).not.toBeNull();
    });

    it("conectar outra loja desliga tudo, recomeça a conferência e esquece o corte", async () => {
      await banco.como(ana, "update contas_canal set id_externo = 'outra-loja'");

      expect(await opcoes()).toEqual([{ vendas_ativas: false, pausa_ativa: false }]);
      expect(await conferidaEm()).toBeNull();
      expect(await banco.conferir("select vendas_desde from sincronizacao_conta")).toEqual([{ vendas_desde: null }]);
    });

    it("desconectar apaga a configuração", async () => {
      await banco.como(ana, "delete from contas_canal");

      expect(await banco.conferir("select 1 from sincronizacao_conta")).toEqual([]);
    });
  });

  describe("reservar_renovacao_token", () => {
    const reservar = async (dono: string, contaId: string, papel: "vendedor" | "servidor" = "vendedor", quem = dono) => {
      const sql = "select reservar_renovacao_token($1, $2) as vez";
      const [{ vez }] = papel === "servidor"
        ? await banco.comoServidor<{ vez: boolean }>(sql, [dono, contaId])
        : await banco.como<{ vez: boolean }>(quem, sql, [dono, contaId]);
      return vez;
    };

    it("só um renova por vez, seja o vendedor ou o servidor", async () => {
      expect(await reservar(ana, conta)).toBe(true);
      expect(await reservar(ana, conta)).toBe(false);
      expect(await reservar(ana, conta, "servidor")).toBe(false);
    });

    it("a reserva vence sozinha, para a conta não ficar presa", async () => {
      await reservar(ana, conta, "servidor");
      await banco.conferir("update contas_canal set renovando_ate = now() - interval '1 second'");

      expect(await reservar(ana, conta)).toBe(true);
    });

    it("ninguém reserva a conta de outro vendedor", async () => {
      expect(await reservar(ana, conta, "vendedor", beto)).toBe(false);
      expect(await reservar(beto, conta, "vendedor", beto)).toBe(false);
      expect(await reservar(beto, conta, "servidor")).toBe(false);
      expect(await banco.conferir("select renovando_ate from contas_canal")).toEqual([{ renovando_ate: null }]);
    });
  });

  describe("a rotina do servidor", () => {
    it.each([
      ["apagar uma conta", "delete from contas_canal"],
      ["apagar uma peça", "delete from produtos"],
      ["apagar um anúncio", "delete from anuncios"],
      ["apagar uma venda", "delete from pedidos"],
      ["apagar um evento", "delete from eventos_sync"],
      ["apagar uma configuração", "delete from sincronizacao_conta"],
      ["cadastrar uma peça", "insert into produtos (user_id, titulo) select user_id, 'Jaqueta' from contas_canal"],
      ["ligar uma opção para quem nunca ligou", "insert into sincronizacao_conta (conta_id, user_id) select id, user_id from contas_canal"],
    ])("não consegue %s", async (_, sql) => {
      await expect(banco.comoServidor(sql)).rejects.toThrow("permission denied");
    });

    it("lê todas as contas e grava o que a sincronização muda", async () => {
      await conectar(beto);
      await configurar(ana, { vendas: true });
      await configurar(beto, { pausa: true });
      const peca = await id(ana, "insert into produtos (user_id, titulo) values ($1, 'Jaqueta')", [ana]);
      const anuncio = await id(ana, "insert into anuncios (user_id, produto_id, canal) values ($1, $2, 'mercado_livre')", [ana, peca]);

      expect(await banco.comoServidor("select 1 from sincronizacao_conta")).toHaveLength(2);
      await banco.comoServidor("update sincronizacao_conta set vendas_conferidas_em = now()");
      await banco.comoServidor("update contas_canal set access_token_cifrado = 'novo' where user_id = $1", [ana]);
      await banco.comoServidor("update produtos set quantidade = 0 where id = $1 and user_id = $2", [peca, ana]);
      await banco.comoServidor(
        "insert into pedidos (user_id, canal, id_externo, anuncio_id, vendido_em) values ($1, 'mercado_livre', '1:MLB1', $2, now())", [ana, anuncio]);
      await banco.comoServidor("select agendar_pausas($1, $2)", [ana, peca]);
      await banco.comoServidor("update eventos_sync set status = 'ok', tentativas = 1, concluido_em = now()");
      await banco.comoServidor("update anuncios set status = 'pausado' where id = $1 and user_id = $2", [anuncio, ana]);

      expect(await banco.conferir("select a.status, e.acao, e.status as evento from eventos_sync e join anuncios a on a.id = e.anuncio_id"))
        .toEqual([{ status: "pausado", acao: "pausar", evento: "ok" }]);
    });
  });
});

describe("agendar_pausas: quais anúncios precisam sair do ar", () => {
  let conta: string;

  beforeAll(async () => {
    banco = await subirBanco();
  }, 60_000);
  afterAll(() => banco.fechar());

  beforeEach(async () => {
    await comVendedores();
    conta = await conectar(ana);
  });

  /** Uma peça da Ana importada do Mercado Livre, com o mesmo item no Enjoei. */
  async function anunciarNosDois({ quantidade = 1, status = "ativo" } = {}) {
    await banco.como(ana, "select importar_anuncio_mercado_livre($1, 'MLB1', null, 'Jaqueta', 10000, $2, 'ativo')", [conta, quantidade]);
    const [{ produto_id: peca }] = await banco.como<{ produto_id: string }>(ana, "select produto_id from anuncios where id_externo = 'MLB1'");
    await banco.como(ana, "insert into anuncios (user_id, produto_id, canal, url) values ($1, $2, 'enjoei', 'https://enjoei.test/1')", [ana, peca]);
    await banco.como(ana, "update anuncios set status = $1::status_anuncio where id_externo = 'MLB1'", [status]);
    return peca;
  }
  const venderNoEnjoei = (peca: string) => banco.como(ana, "select registrar_venda_manual($1, 'enjoei', 8990)", [peca]);
  async function salvarFicha(peca: string, quantidade: number) {
    const [{ versao }] = await banco.conferir<{ versao: string }>(
      "select to_json(atualizado_em) #>> '{}' as versao from produtos where id = $1", [peca]);
    await banco.como(ana, "select salvar_peca($1, $2, 'Jaqueta', null, $3, 0, 'https://enjoei.test/1', null)", [peca, versao, quantidade]);
  }
  const eventos = () => banco.conferir(
    "select a.canal, e.acao, e.status from eventos_sync e join anuncios a on a.id = e.anuncio_id order by a.canal, e.criado_em");

  const PAUSAR_ML = { canal: "mercado_livre", acao: "pausar", status: "pendente" };
  const ALERTAR_ENJOEI = { canal: "enjoei", acao: "alertar_enjoei", status: "alerta_manual" };

  it.each(["ativo", "pausado", "encerrado"])(
    "a venda no Enjoei pede a pausa no Mercado Livre mesmo com o anúncio %s no Pilar, e não alerta quem vendeu",
    async (status) => {
      await venderNoEnjoei(await anunciarNosDois({ status }));

      expect(await eventos()).toEqual([PAUSAR_ML]);
      expect(await banco.conferir("select 1 from eventos_sync where pedido_id is not null")).toHaveLength(1);
    },
  );

  it("a venda no Mercado Livre alerta o Enjoei e não pede para pausar o próprio anúncio que vendeu", async () => {
    await banco.como(ana, "select registrar_venda_manual($1, 'mercado_livre', 8990)", [await anunciarNosDois()]);

    expect(await eventos()).toEqual([ALERTAR_ENJOEI]);
  });

  it("com estoque sobrando, nenhum caminho pede pausa", async () => {
    const peca = await anunciarNosDois({ quantidade: 3 });
    await venderNoEnjoei(peca);
    await salvarFicha(peca, 1);

    expect(await eventos()).toEqual([]);
  });

  it("zerar a peça pela ficha pede a pausa em todos os canais, uma vez só", async () => {
    const peca = await anunciarNosDois();
    await salvarFicha(peca, 0);
    expect(await eventos()).toEqual([PAUSAR_ML, ALERTAR_ENJOEI]);

    // Depois de resolvidas, mexer na ficha da peça já vendida não reabre nada.
    await banco.como(ana, "select confirmar_pausa_manual(id) from anuncios");
    await salvarFicha(peca, 0);
    expect(await eventos()).toEqual([{ ...PAUSAR_ML, status: "ok" }, { ...ALERTAR_ENJOEI, status: "ok" }]);
  });

  it("um aviso de outro tipo no anúncio não segura a pausa ao juntar as peças", async () => {
    const importada = await anunciarNosDois();
    const manual = await id(ana, "insert into produtos (user_id, titulo, quantidade) values ($1, 'Jaqueta', 1)", [ana]);
    await banco.conferir(`insert into eventos_sync (user_id, anuncio_id, acao, status)
      select user_id, id, 'venda_cancelada', 'alerta_manual' from anuncios where id_externo = 'MLB1'`);

    await banco.como(ana, "select juntar_pecas($1, $2, 0, true)", [importada, manual]);

    expect(await eventos()).toContainEqual(PAUSAR_ML);
  });

  it("uma pausa esquecida de antes de ligar a pausa automática não impede a nova", async () => {
    const peca = await anunciarNosDois();
    await salvarFicha(peca, 0);
    await configurar(ana, { pausa: true });

    await salvarFicha(peca, 1);
    await salvarFicha(peca, 0);
    expect(await eventos()).toEqual([{ ...PAUSAR_ML, status: "ok" }, PAUSAR_ML, { ...ALERTAR_ENJOEI, status: "ok" }, ALERTAR_ENJOEI]);

    await salvarFicha(peca, 1);
    await salvarFicha(peca, 0);
    expect((await eventos() as { status: string }[]).filter(({ status }) => status !== "ok")).toHaveLength(2);
    expect(await eventos()).toHaveLength(6);
  });

  it("não alcança a peça de outro vendedor, nem quando quem chama é o servidor", async () => {
    const peca = await anunciarNosDois();

    await expect(banco.como(beto, "select agendar_pausas($1, $2)", [ana, peca])).rejects.toThrow("permission denied");
    await banco.comoServidor("select agendar_pausas($1, $2)", [beto, peca]);

    expect(await eventos()).toEqual([]);
  });
});

describe("data de corte das vendas", () => {
  it("o anúncio que já existia vale desde a importação, e reimportar não muda isso", async () => {
    banco = await subirBanco({ migrations: MIGRATIONS.filter((nome) => nome < BASE) });
    await comVendedores();
    const conta = await conectar(ana);
    const importar = (mlb: string) =>
      banco.como(ana, "select importar_anuncio_mercado_livre($1, $2, null, 'Jaqueta', 10000, 1, 'ativo')", [conta, mlb]);
    const desde = async (mlb: string) =>
      (await banco.conferir<{ criado_em: Date }>("select criado_em from anuncios where id_externo = $1", [mlb]))[0].criado_em;

    await importar("MLB1");
    await banco.conferir("update produtos set criado_em = '2026-12-25T14:21:00Z'");
    await banco.aplicar(BASE);
    await importar("MLB1");
    await importar("MLB2");

    expect(await desde("MLB1")).toEqual(new Date("2026-12-25T14:21:00Z"));
    expect((await desde("MLB2")).getTime()).toBeGreaterThan(Date.now() - 60_000);
    await banco.fechar();
  }, 60_000);
});
