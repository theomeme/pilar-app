// @vitest-environment node
import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { cifrar } from "@/lib/mercado-livre/cripto";
import { createClienteSincronizacao } from "@/lib/supabase/sincronizacao";
import { apiFalsa, itemFalso, pedidoFalso, type ItemFalso, type PedidoFalso } from "@/testes/mercado-livre-falso";
import type { ContaSincronizada } from "./processar";
import { processarPedido, processarVendas } from "./vendas";

const AGORA = "2026-12-29T15:20:00.000Z";
const IMPORTACAO = "2026-12-25T14:21:00.000Z";

const ligada: ContaSincronizada = {
  conta_id: "conta-1",
  user_id: "user-1",
  vendas_conferidas_em: "2026-12-29T15:15:00.000Z",
  vendas_desde: null,
  ultimo_erro: null,
  atualizada_em: "2026-12-29T15:15:00.000Z",
};

let log: MockInstance<typeof console.error>;
let rpcs: [string, Record<string, unknown>][];
let gravacoes: { tabela: string; filtros: Record<string, string>; campos: Record<string, unknown> }[];
let apagados: { tabela: string; filtros: Record<string, string> }[];
let consultas: URL[];
let pedidosAoMl: URL[];

let controle: { chave: string; visto_em: string; quantidade: number }[] = [];

type Respostas = {
  controle?: { chave: string; visto_em: string; quantidade: number }[];
  pedidos?: PedidoFalso[];
  /** Anúncios ativos no Pilar com a peça sem estoque. */
  semEstoque?: string[];
  itens?: ItemFalso[];
  /** O que o banco responde a uma função. Um objeto com `code` é um erro. */
  rpc?: (nome: string, parametros: Record<string, unknown>) => unknown;
  ml?: (url: URL) => Response | undefined;
  contas?: object[];
  tokens?: object;
  /** Falso: o ponto de partida mudou no banco, e a gravação não acha a linha. */
  gravou?: boolean;
  /** O delete que libera o aviso do pedido falha. */
  falhaAoLiberar?: boolean;
};

/** O Supabase e o Mercado Livre, os dois pelo `fetch`. */
function servidores({ pedidos = [], semEstoque = [], itens = [], rpc, ml, contas = [], tokens, gravou = true, falhaAoLiberar = false, controle: linhas = [] }: Respostas = {}) {
  controle = linhas;
  const mercadoLivre = apiFalsa(itens, [], pedidos);
  vi.stubGlobal("fetch", async (endereco: string | URL, opcoes: RequestInit = {}) => {
    const url = new URL(endereco);
    if (url.hostname === "api.mercadolibre.com") {
      pedidosAoMl.push(url);
      return ml?.(url) ?? mercadoLivre(url);
    }

    const tabela = url.pathname.replace("/rest/v1/", "");
    if (tabela.startsWith("rpc/")) {
      const parametros = JSON.parse(String(opcoes.body));
      rpcs.push([tabela.slice(4), parametros]);
      const resposta = rpc?.(tabela.slice(4), parametros) ?? (tabela === "rpc/reservar_aviso_pedido" ? true : "baixada");
      const falhou = typeof resposta === "object" && "code" in resposta;
      return Response.json(resposta, { status: falhou ? 500 : 200 });
    }
    if (opcoes.method === "PATCH") {
      gravacoes.push({ tabela, filtros: Object.fromEntries(url.searchParams), campos: JSON.parse(String(opcoes.body)) });
      return Response.json(gravou ? [{ conta_id: "conta-1" }] : []);
    }
    if (opcoes.method === "DELETE") {
      apagados.push({ tabela, filtros: Object.fromEntries(url.searchParams) });
      if (falhaAoLiberar) return Response.json({ code: "57014", message: "canceling statement due to statement timeout" }, { status: 500 });
      return new Response(null, { status: 204 });
    }

    consultas.push(url);
    if (tabela === "sincronizacao_conta") return Response.json(contas);
    if (tabela === "controle_aviso_ml") return Response.json(controle);
    if (tabela === "contas_canal") {
      return Response.json([{
        id: `conta-de-${url.searchParams.get("user_id")?.slice(3)}`,
        user_id: url.searchParams.get("user_id")?.slice(3),
        apelido: "LOJA",
        id_externo: "1001",
        access_token_cifrado: cifrar("token-secreto"),
        refresh_token_cifrado: cifrar("refresh-secreto"),
        token_expira_em: "2026-12-29T20:00:00Z",
        ...tokens,
      }]);
    }
    if (url.searchParams.get("select") === "criado_em") return Response.json([{ criado_em: IMPORTACAO }]);
    return Response.json(semEstoque.map((mlb) => ({ id: `anuncio-${mlb}`, id_externo: mlb, produto_id: `peca-${mlb}` })));
  });
}

const conferir = (conta: Partial<ContaSincronizada> = {}, prazo = Date.now() + 40_000, vendaSimuladaEm?: string) =>
  processarVendas(createClienteSincronizacao(), { ...ligada, ...conta }, prazo, vendaSimuladaEm);
const conferidasEm = () =>
  gravacoes.filter(({ campos }) => campos.vendas_conferidas_em).map(({ campos }) => campos.vendas_conferidas_em);
const errosGravados = () => gravacoes.map(({ campos }) => campos.ultimo_erro).filter(Boolean);
const vendidos = () => rpcs.filter(([nome]) => nome === "registrar_venda_mercado_livre").map(([, p]) => p.p_pedido_externo);
const em = (data: string, numero = Date.parse(data)) => pedidoFalso(numero, { date_closed: data, date_last_updated: data });

beforeEach(() => {
  rpcs = [];
  gravacoes = [];
  apagados = [];
  consultas = [];
  pedidosAoMl = [];
  log = vi.spyOn(console, "error").mockImplementation(() => {});
  vi.useFakeTimers({ now: new Date(AGORA), toFake: ["Date"] });
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://pilar.supabase.co");
  vi.stubEnv("SUPABASE_SYNC_KEY", "sb_secret_teste_ficticio");
  vi.stubEnv("ML_TOKEN_KEY", randomBytes(32).toString("base64"));
  vi.stubEnv("ML_MOCK", "");
  vi.stubEnv("SYNC_VENDAS", "1");
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("conferência das vendas", () => {
  it("a venda anterior simulada já registrada não aparece como ignorada", async () => {
    vi.stubEnv("ML_MOCK", "1");
    const quando = String(Date.parse("2026-12-29T15:16:00Z"));
    servidores({ rpc: () => "repetida" });

    await expect(conferir({}, Date.now() + 40_000, quando)).resolves.toBe("ja_descontada");
  });

  it("recupera a venda cujo aviso se perdeu e guarda até onde leu", async () => {
    servidores({
      pedidos: [pedidoFalso(200, {
        date_closed: "2026-12-29T15:16:00Z",
        order_items: [
          { item: { id: "MLB1" }, quantity: 2, unit_price: 35.9 },
          { item: { id: "MLB2" }, quantity: 1, unit_price: 80 },
        ],
      })],
    });

    await conferir();

    const venda = { p_user_id: "user-1", p_conta_id: "conta-1", p_pedido_externo: "200", p_vendido_em: "2026-12-29T15:16:00.000Z" };
    expect(rpcs).toEqual([
      ["registrar_venda_mercado_livre", { ...venda, p_item_externo: "MLB1", p_quantidade: 2, p_bruto_centavos: 7180 }],
      ["registrar_venda_mercado_livre", { ...venda, p_item_externo: "MLB2", p_quantidade: 1, p_bruto_centavos: 8000 }],
    ]);
    expect(gravacoes).toEqual([{
      tabela: "sincronizacao_conta",
      filtros: {
        conta_id: "eq.conta-1",
        user_id: "eq.user-1",
        vendas_ativas: "eq.true",
        vendas_conferidas_em: "eq.2026-12-29T15:15:00.000Z",
        vendas_desde: "is.null",
        select: "conta_id",
      },
      campos: { vendas_conferidas_em: AGORA, ultimo_erro: null, atualizada_em: AGORA },
    }]);
  });

  it("volta duas horas, para o pedido que o Mercado Livre demorou a listar", async () => {
    servidores({ pedidos: [em("2026-12-29T13:20:00Z")] });

    await conferir();

    expect(vendidos()).toHaveLength(1);
    expect(pedidosAoMl[0].searchParams.get("order.date_last_updated.from")).toBe("2026-12-29T13:00:00.000-00:00");
    expect(pedidosAoMl[0].searchParams.has("order.date_last_updated.to")).toBe(false);
  });

  it("sem conferência, começa no corte escolhido e não na importação", async () => {
    servidores();

    await conferir({ vendas_conferidas_em: null, vendas_desde: "2026-12-29T14:05:00.000Z" });

    expect(consultas.find((url) => url.searchParams.get("select") === "criado_em")).toBeUndefined();
    expect(pedidosAoMl[0].searchParams.get("order.date_last_updated.from")).toBe("2026-12-29T12:00:00.000-00:00");
  });

  it("na primeira vez lê desde a importação, sem deixar buraco entre as janelas", async () => {
    // Um pedido a cada meia hora, da importação até agora.
    const pedidos: PedidoFalso[] = [];
    for (let t = Date.parse(IMPORTACAO); t < Date.parse(AGORA); t += 30 * 60_000) pedidos.push(em(new Date(t).toISOString()));
    servidores({ pedidos });

    await conferir({ vendas_conferidas_em: null });

    expect(new Set(vendidos())).toEqual(new Set(pedidos.map(({ id }) => String(id))));
    expect(conferidasEm()).toEqual([...conferidasEm()].sort());
    expect(conferidasEm().at(-1)).toBe(AGORA);
    // Cada janela só grava se o banco ainda estiver no ponto que a anterior deixou.
    expect(gravacoes.map(({ filtros }) => filtros.vendas_conferidas_em))
      .toEqual(["is.null", ...conferidasEm().slice(0, -1).map((ponto) => `eq.${ponto}`)]);
    expect(consultas.find((url) => url.searchParams.get("select") === "criado_em")?.searchParams.get("user_id")).toBe("eq.user-1");
  });

  it("para na primeira janela se o ponto de partida mudou no meio", async () => {
    servidores({ gravou: false });

    await conferir({ vendas_conferidas_em: null });

    expect(pedidosAoMl).toHaveLength(1);
    expect(gravacoes).toHaveLength(1);
  });

  it.each([
    ["baixada", "descontada"],
    ["antes_do_corte", "ignorada"],
  ])("no modo simulado, a venda anterior que o banco chama de %s aparece como %s", async (doBanco, naTela) => {
    vi.stubEnv("ML_MOCK", "1");
    servidores({ rpc: () => doBanco });

    const venda = String(Date.parse("2026-12-29T15:16:00Z"));
    await expect(processarVendas(createClienteSincronizacao(), { ...ligada }, Date.now() + 40_000, venda)).resolves.toBe(naTela);
  });

  it("se uma janela falha, guarda só até a anterior e a próxima execução continua dali", async () => {
    let respostas = 0;
    servidores({
      pedidos: [em("2026-12-26T03:00:00Z", 1), em("2026-12-29T03:00:00Z", 2)],
      ml: () => (++respostas === 4 ? new Response(null, { status: 503 }) : undefined),
    });

    await expect(conferir({ vendas_conferidas_em: null })).rejects.toMatchObject({ codigo: "temporario" });
    expect(conferidasEm()).toEqual(["2026-12-25T18:00:00.000Z", "2026-12-26T00:00:00.000Z", "2026-12-26T06:00:00.000Z"]);
    expect(errosGravados()).toEqual(["temporario"]);
    expect(vendidos()).toEqual(["1"]);

    await conferir({ vendas_conferidas_em: String(conferidasEm().at(-1)), ultimo_erro: "temporario" });
    expect(vendidos()).toContain("2");
    expect(gravacoes.at(-1)?.campos).toMatchObject({ vendas_conferidas_em: AGORA, ultimo_erro: null });
  });

  it("quando o prazo acaba, para entre duas janelas sem dar erro", async () => {
    // Cada resposta do Mercado Livre leva 15 segundos.
    servidores({ ml: () => void vi.setSystemTime(Date.now() + 15_000) });

    await conferir({ vendas_conferidas_em: null });

    expect(conferidasEm()).toHaveLength(3);
    expect(errosGravados()).toEqual([]);
  });

  it("não avança se o banco recusa uma venda", async () => {
    servidores({ pedidos: [em("2026-12-29T15:00:00Z")], rpc: () => ({ code: "57014", message: "tempo esgotado" }) });

    await expect(conferir()).rejects.toMatchObject({ codigo: "banco_57014" });
    expect(conferidasEm()).toEqual([]);
    expect(errosGravados()).toEqual(["banco_57014"]);
  });

  it("não avança se o vendedor desligou a baixa no meio, senão a venda se perde", async () => {
    servidores({ pedidos: [em("2026-12-29T15:00:00Z")], rpc: () => "desligada" });

    await conferir();

    expect(gravacoes).toEqual([]);
  });

  it("um pedido ilegível segura a conferência e aparece como erro, mas não impede as outras vendas", async () => {
    const ilegivel = { ...em("2026-12-29T01:00:00Z", 1), order_items: [] };
    servidores({ pedidos: [ilegivel, em("2026-12-29T01:30:00Z", 2), em("2026-12-29T15:00:00Z", 3)] });

    await expect(conferir({ vendas_conferidas_em: "2026-12-29T00:00:00Z" })).rejects.toMatchObject({ codigo: "pedido_ilegivel" });

    expect(vendidos()).toEqual(["2", "3"]);
    expect(conferidasEm()).toEqual([]);
    expect(errosGravados()).toEqual(["pedido_ilegivel"]);
  });

  it("cancelado avisa, e o que ainda não foi pago não faz nada", async () => {
    servidores({
      pedidos: [
        pedidoFalso(1, { status: "cancelled", date_last_updated: "2026-12-29T15:00:00Z" }),
        pedidoFalso(2, { status: "payment_required", date_last_updated: "2026-12-29T15:00:00Z" }),
      ],
    });

    await conferir();

    expect(rpcs).toEqual([["marcar_venda_cancelada", { p_user_id: "user-1", p_pedido_externo: "1" }]]);
  });

  it("pedido de outra loja é recusado", async () => {
    const deOutra = pedidoFalso(1, { seller: { id: 9999 } });
    servidores({ ml: () => Response.json({ results: [deOutra], paging: { total: 1 } }) });

    await expect(conferir()).rejects.toMatchObject({ codigo: "outro_vendedor" });
    expect(rpcs).toEqual([]);
  });

  describe("sem acesso às vendas", () => {
    it("guarda o motivo, para Canais pedir a reconexão", async () => {
      servidores({ ml: () => new Response(null, { status: 403 }) });
      await expect(conferir()).rejects.toMatchObject({ codigo: "sem_permissao" });

      servidores({ tokens: { access_token_cifrado: null } });
      await expect(conferir()).rejects.toMatchObject({ codigo: "reconectar" });

      expect(errosGravados()).toEqual(["sem_permissao", "reconectar"]);
    });

    it.each(["sem_permissao", "reconectar"])("com %s, só tenta de novo depois de uma hora", async (ultimo_erro) => {
      servidores();

      await conferir({ ultimo_erro, atualizada_em: "2026-12-29T14:21:00Z" });
      expect([...consultas, ...pedidosAoMl, ...gravacoes]).toEqual([]);

      await conferir({ ultimo_erro, atualizada_em: "2026-12-29T14:19:00Z" });
      expect(gravacoes.at(-1)?.campos).toMatchObject({ ultimo_erro: null });
    });

    it("uma falha passageira não espera", async () => {
      servidores();

      await conferir({ ultimo_erro: "temporario" });

      expect(pedidosAoMl).toHaveLength(1);
    });
  });

  it("traz do canal o status dos anúncios sem estoque, e pede a pausa do que continua à venda", async () => {
    servidores({
      semEstoque: ["MLB1", "MLB2", "MLB3", "MLB4"],
      itens: [itemFalso(1, { status: "paused" }), itemFalso(2, { status: "closed" }), itemFalso(3)],
    });

    await conferir();

    expect(rpcs).toEqual([
      ...[["ativo", "anuncio-MLB3"], ["pausado", "anuncio-MLB1"], ["encerrado", "anuncio-MLB2"]]
        .map(([status, id]) => ["registrar_leituras_de_pausa", {
          p_user_id: "user-1", p_conta_id: "conta-1", p_anuncios: [id], p_status: status, p_observado_em: AGORA,
        }]),
      ["agendar_pausas", { p_user_id: "user-1", p_produto_id: "peca-MLB3" }],
    ]);
    const filtros = Object.fromEntries(consultas.at(-1)!.searchParams);
    expect(filtros).toMatchObject({ user_id: "eq.user-1", conta_id: "eq.conta-1", "produtos.quantidade": "eq.0" });
  });
});

describe("um pedido só", () => {
  const contas = [
    { conta_id: "conta-1", user_id: "user-1", contas_canal: { id_externo: "1001" } },
    { conta_id: "conta-2", user_id: "user-2", contas_canal: { id_externo: "1001" } },
  ];
  const liberado = { tabela: "controle_aviso_ml", filtros: { user_id: "eq.user-1", loja_id: "eq.1001", chave: "eq.pedido:200" } };

  it("o aviso vale para cada vendedor que tem a loja, e a falha de um não para o outro", async () => {
    let respostas = 0;
    servidores({ contas, pedidos: [pedidoFalso(200)], ml: () => (++respostas === 1 ? new Response(null, { status: 500 }) : undefined) });

    await expect(processarPedido("200", { lojaId: "1001" })).resolves.toEqual({ vendas: 1, falhas: 1 });

    expect(Object.fromEntries(consultas[0].searchParams)).toMatchObject({
      vendas_ativas: "eq.true",
      "contas_canal.canal": "eq.mercado_livre",
      "contas_canal.id_externo": "eq.1001",
    });
    expect(rpcs.filter(([nome]) => nome === "registrar_venda_mercado_livre").map(([, parametros]) => [parametros.p_user_id, parametros.p_conta_id]))
      .toEqual([["user-2", "conta-2"]]);
    expect(log.mock.calls.flat()).toEqual(["Sincronização: pedido 200 da conta conta-1 falhou (temporario)."]);
  });

  it.each([
    ["pedido repetido", "2026-12-29T15:19:50.000Z", 4, []],
    // O pedido não foi lido, então o próximo aviso dele não é repetido.
    ["limite da loja", AGORA, 30, [liberado]],
  ] as const)("aviso descartado por %s não busca o pedido e registra só o motivo", async (motivo, visto, quantidade, liberados) => {
    servidores({
      contas: contas.slice(0, 1),
      pedidos: [pedidoFalso(200)],
      rpc: (nome) => (nome === "reservar_aviso_pedido" ? false : "baixada"),
      controle: [
        { chave: "pedido:200", visto_em: visto, quantidade: 1 },
        { chave: "minuto:2026-12-29T15:20:00", visto_em: AGORA, quantidade },
      ],
    });

    await expect(processarPedido("200", { lojaId: "1001" })).resolves.toEqual({ vendas: 0, falhas: 0 });

    expect(pedidosAoMl).toEqual([]);
    expect(rpcs).toEqual([["reservar_aviso_pedido", { p_user_id: "user-1", p_loja_id: "1001", p_pedido_id: "200" }]]);
    expect(apagados).toEqual(liberados);
    expect(log).toHaveBeenCalledExactlyOnceWith(`Sincronização: aviso do pedido 200 da loja 1001 descartado (${motivo}).`);
    expect(log.mock.calls.flat().join(" ")).not.toMatch(/token|COMPRADOR|secreto/i);
  });

  it.each([
    ["ainda não foi pago", { pedidos: [pedidoFalso(200, { status: "payment_in_process" })] }],
    ["não pôde ser lido", { ml: () => new Response(null, { status: 500 }) }],
  ] satisfies [string, Respostas][])("o pedido que %s não segura o aviso do pagamento, que pode vir em segundos", async (_, respostas) => {
    servidores({ contas: contas.slice(0, 1), ...respostas });

    await processarPedido("200", { lojaId: "1001" });

    expect(vendidos()).toEqual([]);
    expect(apagados).toEqual([liberado]);
  });

  it("se o banco não libera o aviso, o pedido segue e o log leva só o código", async () => {
    servidores({
      contas: contas.slice(0, 1),
      pedidos: [pedidoFalso(200, { status: "payment_in_process" })],
      falhaAoLiberar: true,
    });

    await expect(processarPedido("200", { lojaId: "1001" })).resolves.toEqual({ vendas: 0, falhas: 0 });

    expect(apagados).toEqual([liberado]);
    expect(log).toHaveBeenCalledExactlyOnceWith(
      "Sincronização: não foi possível liberar o aviso do pedido 200 da loja 1001 (57014).",
    );
    expect(log.mock.calls.flat().join(" ")).not.toMatch(/COMPRADOR|token|secreto|timeout/i);
  });

  it.each(["paid", "cancelled"])("o pedido já resolvido (%s) segura os avisos repetidos", async (status) => {
    servidores({ contas: contas.slice(0, 1), pedidos: [pedidoFalso(200, { status })] });

    await expect(processarPedido("200", { lojaId: "1001" })).resolves.toMatchObject({ falhas: 0 });

    expect(apagados).toEqual([]);
  });

  it("sem permissão num aviso fica só no log: um aviso falso não pode parar a conferência por uma hora", async () => {
    servidores({ contas: contas.slice(0, 1), ml: () => new Response(null, { status: 403 }) });

    await expect(processarPedido("200", { lojaId: "1001" })).resolves.toEqual({ vendas: 0, falhas: 1 });

    expect(gravacoes).toEqual([]);
    expect(log).toHaveBeenCalledExactlyOnceWith("Sincronização: pedido 200 da conta conta-1 falhou (sem_permissao).");
  });

  it("se o acesso da conta venceu, o aviso já mostra que precisa reconectar", async () => {
    servidores({ contas: contas.slice(0, 1), ml: () => new Response(null, { status: 401 }) });

    await expect(processarPedido("200", { lojaId: "1001" })).resolves.toEqual({ vendas: 0, falhas: 1 });

    expect(gravacoes).toEqual([expect.objectContaining({
      tabela: "sincronizacao_conta",
      filtros: expect.objectContaining({ conta_id: "eq.conta-1", user_id: "eq.user-1" }),
      campos: expect.objectContaining({ ultimo_erro: "reconectar" }),
    })]);
  });

  it("não guarda erro nem avança a conferência: um aviso falso não pode mexer na tela", async () => {
    servidores({ contas });

    await expect(processarPedido("404", { lojaId: "1001" })).resolves.toEqual({ vendas: 0, falhas: 2 });

    expect(gravacoes).toEqual([]);
  });

  it("recusa o pedido de outra loja, mesmo com o acesso do vendedor", async () => {
    servidores({ contas: contas.slice(0, 1), pedidos: [pedidoFalso(200, { seller: { id: 9999 } })] });

    await expect(processarPedido("200", { lojaId: "1001" })).resolves.toEqual({ vendas: 0, falhas: 1 });

    expect(rpcs.map(([nome]) => nome)).toEqual(["reservar_aviso_pedido"]);
  });

  it("depois da venda, tira do sino o anúncio que o Mercado Livre já pausou", async () => {
    servidores({
      contas: contas.slice(0, 1),
      pedidos: [pedidoFalso(200)],
      semEstoque: ["MLB1"],
      itens: [itemFalso(1, { status: "paused" })],
    });

    await processarPedido("200", { lojaId: "1001" });

    expect(rpcs).toContainEqual(["registrar_leituras_de_pausa", {
      p_user_id: "user-1", p_conta_id: "conta-1", p_anuncios: ["anuncio-MLB1"], p_status: "pausado", p_observado_em: AGORA,
    }]);
  });

  it("a venda repetida, ou de um anúncio que não está no Pilar, não conta como venda nova", async () => {
    servidores({ contas, pedidos: [pedidoFalso(200)], rpc: (_, { p_user_id }) => (p_user_id === "user-1" ? "repetida" : "sem_anuncio") });

    await expect(processarPedido("200", { lojaId: "1001" })).resolves.toEqual({ vendas: 0, falhas: 0 });
  });

  it("a venda simulada procura só a conta de quem clicou", async () => {
    servidores();

    await processarPedido("200", { userId: "user-1" });

    expect(consultas[0].searchParams.get("user_id")).toBe("eq.user-1");
    expect(consultas[0].searchParams.has("contas_canal.id_externo")).toBe(false);
  });

  it("com a baixa não liberada no ambiente, não consulta nada", async () => {
    vi.stubEnv("SYNC_VENDAS", "");
    servidores({ contas });

    await expect(processarPedido("200", { lojaId: "1001" })).resolves.toEqual({ vendas: 0, falhas: 0 });
    expect(consultas).toEqual([]);
  });
});
