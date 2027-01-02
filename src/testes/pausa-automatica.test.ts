// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { obterTokenValido } from "@/lib/mercado-livre/conta";
import { processarPausas } from "@/lib/sincronizacao/pausas";
import type { ContaSincronizada } from "@/lib/sincronizacao/processar";
import { createClienteSincronizacao } from "@/lib/supabase/sincronizacao";
import { subirBanco } from "./banco";

vi.mock("@/lib/mercado-livre/conta", () => ({ obterTokenValido: vi.fn() }));

type Reserva = { id: string; reserva_id: string; versao_estoque: string; travado_ate: Date };
type Id = { id: string };

let banco: Awaited<ReturnType<typeof subirBanco>>;
let vendedor: string;
let outra: string;
let conta: string;
let peca: string;
let anuncio: string;
let ml: ReturnType<typeof vi.fn<(metodo: string, init?: RequestInit) => Response | Promise<Response>>>;

beforeAll(async () => {
  banco = await subirBanco({ permissaoAutomatica: false });
}, 30_000);
afterAll(() => banco.fechar());

const como = <T,>(sql: string, params: unknown[] = []) => banco.como<T>(vendedor, sql, params);
const servidor = <T,>(sql: string, params: unknown[] = []) => banco.comoServidor<T>(sql, params);
const reservar = (user = vendedor, contaId = conta) => servidor<Reserva>("select * from reservar_pausas($1, $2)", [user, contaId]);
const chave = (reserva: Reserva) => [vendedor, conta, reserva.id, reserva.reserva_id, reserva.versao_estoque];
const conferir = (reserva: Reserva, etapa: string) => servidor<{ decisao: string; observado_em: Date }>(
  "select * from conferir_reserva_pausa($1, $2, $3, $4, $5, $6)", [...chave(reserva), etapa]);
const terminar = (reserva: Reserva) => servidor(
  "select finalizar_reserva_pausa($1, $2, $3, $4, $5, 'ja_fora_do_ar', 'pausado', clock_timestamp()) as gravou", chave(reserva));
const eventos = () => como<{
  status: string; erro: string | null; resultado_pausa: string | null; tentativas: number;
  proxima_tentativa_em: Date; versao_estoque: string;
}>(`select status, erro, resultado_pausa, tentativas, proxima_tentativa_em, versao_estoque
     from eventos_sync where acao = 'pausar' order by criado_em`);
const ficha = () => como("select * from situacao_pausa_peca($1) where anuncio_id = $2", [peca, anuncio]);
const estoque = () => como("select quantidade, status, preco_centavos from produtos join anuncios on produtos.id = anuncios.produto_id where anuncios.id = $1", [anuncio]);
const vender = (canal = "enjoei") => como("select registrar_venda_manual($1, $2, 8990)", [peca, canal]);
const ativar = (ligar = true) => como("select configurar_sincronizacao(null, $1)", [ligar]);
const repor = (quantidade = 1) => como("update produtos set quantidade = $1 where id = $2", [quantidade, peca]);
const remoto = (status: string, seller_id = 1001) => Response.json({ status, id: "MLB1", seller_id });

async function importar(status: string, observadoEm?: string) {
  await como(`select importar_anuncio_mercado_livre($1, 'MLB1', 'https://ml.test/MLB1', 'Jaqueta',
      10000, 50, $2, null, $3, coalesce($4::timestamptz, clock_timestamp()), '1001')`,
  [conta, status === "active" ? "ativo" : status === "paused" ? "pausado" : "encerrado", status, observadoEm ?? null]);
}

beforeEach(async () => {
  await banco.conferir("delete from auth.users");
  vendedor = await banco.criarVendedor();
  outra = await banco.criarVendedor();
  [{ id: conta }] = await como<Id>("insert into contas_canal (user_id, canal, id_externo) values ($1, 'mercado_livre', '1001') returning id", [vendedor]);
  await como("select importar_anuncio_mercado_livre($1, 'MLB1', 'https://ml.test/MLB1', 'Jaqueta', 10000, 1, 'ativo')", [conta]);
  [{ id: anuncio, produto_id: peca }] = await como<Id & { produto_id: string }>("select id, produto_id from anuncios");
  await como("insert into anuncios (user_id, produto_id, canal, url) values ($1, $2, 'enjoei', 'https://www.enjoei.com.br/p/jaqueta')", [vendedor, peca]);

  vi.stubEnv("SYNC_PAUSA", "1");
  vi.stubEnv("ML_MOCK", "");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://pilar.test");
  vi.stubEnv("SUPABASE_SYNC_KEY", "sb_secret_ficticia");
  vi.mocked(obterTokenValido).mockReset().mockResolvedValue({ ok: true, contaId: conta, idExterno: "1001", accessToken: "token-ficticio" });
  vi.spyOn(console, "info").mockImplementation(() => {});
  ml = vi.fn<(metodo: string, init?: RequestInit) => Response | Promise<Response>>()
    .mockImplementation((metodo) => remoto(metodo === "PUT" ? "paused" : "active"));

  vi.stubGlobal("fetch", vi.fn(async (endereco: URL, init?: RequestInit) => {
    const url = new URL(endereco);
    if (url.hostname === "api.mercadolibre.com" && url.pathname === "/items/MLB1") {
      return ml(init?.method ?? "GET", init);
    }
    if (url.hostname !== "pilar.test") throw new Error("Endereço inesperado");
    const funcao = url.pathname.split("/").at(-1);
    const args = Object.entries(JSON.parse(String(init?.body)));
    const parametros = args.map(([nome], i) => `${nome} => $${i + 1}`).join(", ");
    const chamada = `${funcao}(${parametros})`;
    const valores = args.map(([, valor]) => valor);
    if (funcao === "finalizar_reserva_pausa") {
      const [linha] = await servidor<{ gravou: boolean }>(`select ${chamada} as gravou`, valores);
      return Response.json(linha.gravou);
    }
    return Response.json(await servidor(`select * from ${chamada}`, valores));
  }));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const rodar = (prazo = Date.now() + 40_000) =>
  processarPausas(createClienteSincronizacao(), { user_id: vendedor, conta_id: conta } as ContaSincronizada, prazo);

describe("fila de pausa", () => {
  it("isola o vendedor, reserva uma vez e rejeita conclusão da reserva vencida", async () => {
    await ativar();
    await vender();
    expect(await reservar(outra)).toEqual([]);
    const lotes = await Promise.all([reservar(), reservar()]);
    expect(lotes.flat()).toHaveLength(1);
    const [primeira] = lotes.flat();
    expect(await reservar()).toEqual([]);
    await servidor("update eventos_sync set travado_ate = now() - interval '1 second' where user_id = $1", [vendedor]);

    const [nova] = await reservar();
    expect(nova.id).toBe(primeira.id);
    expect(nova.reserva_id).not.toBe(primeira.reserva_id);
    expect(await conferir(primeira, "escrever")).toEqual([]);
    expect(await terminar(primeira)).toEqual([{ gravou: false }]);
    expect(await terminar(nova)).toEqual([{ gravou: true }]);
  });

  it("mantém uma pausa aberta por versão, inclusive quando o evento requer ação", async () => {
    await ativar();
    await vender();
    const [{ versao_estoque: versao }] = await eventos();
    await servidor("update eventos_sync set status = 'erro' where user_id = $1", [vendedor]);
    await Promise.all([1, 2].map(() => servidor("select agendar_pausas($1, $2)", [vendedor, peca])));
    expect(await eventos()).toHaveLength(1);
    await como("update produtos set titulo = 'Jaqueta jeans' where id = $1", [peca]);
    expect(await como("select versao_estoque from produtos")).toEqual([{ versao_estoque: versao }]);

    await repor();
    await vender();
    expect(await eventos()).toMatchObject([
      { versao_estoque: versao, resultado_pausa: "obsoleta" },
      { status: "pendente", resultado_pausa: null },
    ]);
    expect((await eventos())[1].versao_estoque).not.toBe(versao);
    expect(await reservar()).toHaveLength(1);
  });

  it("não libera histórico legado nem pedidos anteriores ao corte", async () => {
    await vender();
    await banco.conferir(`insert into eventos_sync (user_id, anuncio_id, acao, criado_em)
      values ($1, $2, 'pausar', now() + interval '1 second')`, [vendedor, anuncio]);
    await ativar();
    expect(await reservar()).toEqual([]);
    expect(await ficha()).toMatchObject([{ pendente: true, automatica: false }]);
  });

  it("impede gravação direta da origem e da reserva pelo vendedor", async () => {
    await vender();
    await expect(como("update eventos_sync set resultado_pausa = 'confirmado_manualmente'")).rejects.toThrow("permission denied");
    await expect(como("update eventos_sync set reserva_id = gen_random_uuid()")).rejects.toThrow("permission denied");
    await expect(como("insert into eventos_sync (user_id, acao) values (auth.uid(), 'pausar')")).rejects.toThrow("permission denied");
    await expect(como("update anuncios set status_observado_em = clock_timestamp()")).rejects.toThrow("permission denied");
    await expect(como("select * from reservar_pausas($1, $2)", [vendedor, conta])).rejects.toThrow("permission denied");
    await expect(banco.como(outra, "select confirmar_pausa_manual($1)", [anuncio])).rejects.toThrow("anuncio_indisponivel");
  });
});

describe("processamento no Mercado Livre", () => {
  it("vende a peça vinculada ao Enjoei, envia apenas o status e confirma a origem na ficha", async () => {
    await ativar();
    expect(await vender()).toEqual([{ registrar_venda_manual: 0 }]);
    expect(await ficha()).toMatchObject([{ pendente: true, automatica: true }]);
    expect(await estoque()).toEqual([{ quantidade: 0, status: "ativo", preco_centavos: 10000 }]);

    await rodar();
    expect(ml.mock.calls.map(([metodo]) => metodo)).toEqual(["GET", "PUT"]);
    expect(ml.mock.calls[1][1]).toMatchObject({ body: '{"status":"paused"}', signal: expect.any(AbortSignal) });
    expect(await estoque()).toEqual([{ quantidade: 0, status: "pausado", preco_centavos: 10000 }]);
    expect(await ficha()).toMatchObject([{ pendente: false, resultado: "pausado_pelo_pilar" }]);
    expect(await como("select canal, bruto_centavos from pedidos")).toEqual([{ canal: "enjoei", bruto_centavos: 8990 }]);
  });

  it("se restar estoque não chama o canal e a venda no Mercado Livre orienta o Enjoei", async () => {
    await ativar();
    await repor(2);
    await vender();
    await rodar();
    expect(await estoque()).toMatchObject([{ quantidade: 1, status: "ativo" }]);
    expect(ml).not.toHaveBeenCalled();

    await vender("mercado_livre");
    await rodar();
    expect(await como("select acao, status from eventos_sync")).toEqual([{ acao: "alertar_enjoei", status: "alerta_manual" }]);
    expect(ml).not.toHaveBeenCalled();
  });

  it.each([["paused", "pausado"], ["closed", "encerrado"]])("conclui quando o GET já mostra %s", async (status, local) => {
    await ativar();
    await vender();
    ml.mockImplementation(() => remoto(status));
    await rodar();
    expect(ml.mock.calls.map(([metodo]) => metodo)).toEqual(["GET"]);
    expect(await estoque()).toMatchObject([{ status: local }]);
    expect(await eventos()).toMatchObject([{ resultado_pausa: "ja_fora_do_ar", status: "ok", tentativas: 1 }]);
  });

  it("lê de novo se o PUT confirmou sem identificar o anúncio", async () => {
    await ativar();
    await vender();
    ml.mockResolvedValueOnce(remoto("active"))
      .mockResolvedValueOnce(Response.json({ status: "paused" }))
      .mockResolvedValueOnce(remoto("paused"));
    await rodar();
    expect(ml.mock.calls.map(([metodo]) => metodo)).toEqual(["GET", "PUT", "GET"]);
    expect(await ficha()).toMatchObject([{ resultado: "ja_fora_do_ar", pendente: false }]);
  });

  it("recupera resposta perdida com GET, inclusive se o vendedor desligou a pausa", async () => {
    await ativar();
    await vender();
    ml.mockResolvedValueOnce(remoto("active")).mockRejectedValueOnce(new TypeError("socket fechado"));
    await rodar();
    expect(await eventos()).toMatchObject([{ status: "pendente", erro: "rede", tentativas: 1 }]);
    expect(await estoque()).toMatchObject([{ status: "ativo" }]);

    await ativar(false);
    await servidor("update eventos_sync set proxima_tentativa_em = now() where user_id = $1", [vendedor]);
    expect(await servidor("select * from contas_com_pausas_em_verificacao($1)", [vendedor]))
      .toEqual([{ conta_id: conta, user_id: vendedor }]);
    ml.mockResolvedValueOnce(remoto("paused"));
    await rodar();
    expect(ml.mock.calls.map(([metodo]) => metodo)).toEqual(["GET", "PUT", "GET"]);
    expect(await eventos()).toMatchObject([{ resultado_pausa: "ja_fora_do_ar", tentativas: 2 }]);
    expect(await como("select quantidade from pedidos")).toEqual([{ quantidade: 1 }]);
  });

  it.each(["repor", "trocar loja", "desligar"])("barra o PUT se o vendedor decide %s durante o GET", async (acao) => {
    await ativar();
    await vender();
    ml.mockImplementationOnce(async () => {
      if (acao === "repor") await repor();
      if (acao === "trocar loja") await como("update contas_canal set id_externo = '9009' where id = $1", [conta]);
      if (acao === "desligar") await ativar(false);
      return remoto("active");
    });
    await rodar();
    expect(ml.mock.calls.map(([metodo]) => metodo)).toEqual(["GET"]);
    expect(await eventos()).toMatchObject(acao === "desligar"
      ? [{ status: "alerta_manual" }] : [{ resultado_pausa: "obsoleta" }]);
    if (acao === "trocar loja") {
      await ativar();
      expect(await reservar()).toEqual([]);
    }
  });

  it.each(["repor", "trocar loja"])("preserva o resultado do PUT quando o vendedor decide %s durante a escrita", async (acao) => {
    await ativar();
    await vender();
    ml.mockResolvedValueOnce(remoto("active")).mockImplementationOnce(async () => {
      if (acao === "repor") await repor();
      else await como("update contas_canal set id_externo = '9009' where id = $1", [conta]);
      return remoto("paused");
    });

    await rodar();
    if (acao === "repor") {
      expect(await estoque()).toMatchObject([{ quantidade: 1, status: "pausado" }]);
      expect(await ficha()).toMatchObject([{ resultado: "pausado_apos_reposicao", pendente: false }]);
    } else {
      expect(await estoque()).toMatchObject([{ quantidade: 0, status: "ativo" }]);
      expect(await eventos()).toMatchObject([{ resultado_pausa: "pausado_pelo_pilar", status: "ok" }]);
      expect(await como("select status_remoto from eventos_sync")).toEqual([{ status_remoto: "pausado" }]);
    }
  });

  it.each([403, 404, 429, 503])("trata HTTP %i sem confirmar pausa", async (codigo) => {
    await ativar();
    await vender();
    ml.mockImplementation(() => new Response(null, { status: codigo, headers: { "Retry-After": "900" } }));
    const antes = Date.now();
    await rodar();
    const [evento] = await eventos();
    expect(evento).toMatchObject({
      erro: `ml_${codigo}`, resultado_pausa: null, tentativas: 1,
      status: [429, 503].includes(codigo) ? "pendente" : "erro",
    });
    if (evento.status === "pendente") expect(evento.proxima_tentativa_em.getTime()).toBeGreaterThanOrEqual(antes + 900_000);
    expect(await ficha()).toMatchObject([{ pendente: true, resultado: null }]);
    expect(ml.mock.calls.map(([metodo]) => metodo)).toEqual(["GET"]);
  });

  it.each(["under_review", "estado_novo"])("mantém pendência para estado %s, sem PUT", async (status) => {
    await ativar();
    await vender();
    ml.mockImplementation(() => remoto(status));
    await rodar();
    expect(await eventos()).toMatchObject([{ status: "pendente", erro: "estado_remoto" }]);
    expect(await estoque()).toMatchObject([{ status: "ativo" }]);
    expect(ml.mock.calls.map(([metodo]) => metodo)).toEqual(["GET"]);
  });

  it("pede reconexão após a sessão falhar e permite um reenvio explícito", async () => {
    await ativar();
    await vender();
    ml.mockImplementation(() => new Response(null, { status: 401 }));
    await rodar();
    expect(obterTokenValido).toHaveBeenLastCalledWith(expect.anything(), vendedor, expect.objectContaining({ acessoRecusado: "token-ficticio" }));
    expect(await eventos()).toMatchObject([{ status: "erro", erro: "ml_401" }]);
    await como("select reenviar_pausa($1)", [anuncio]);
    expect(await eventos()).toMatchObject([{ resultado_pausa: "obsoleta" }, { status: "pendente", tentativas: 0 }]);
  });

  it("rejeita token de outra loja e resposta de outro vendedor", async () => {
    await ativar();
    await vender();
    vi.mocked(obterTokenValido).mockResolvedValueOnce({ ok: true, contaId: conta, idExterno: "2002", accessToken: "outro" });
    await rodar();
    expect(ml).not.toHaveBeenCalled();
    expect(await eventos()).toMatchObject([{ status: "erro", erro: "loja_divergente" }]);

    await como("select reenviar_pausa($1)", [anuncio]);
    ml.mockImplementation(() => remoto("active", 2002));
    await rodar();
    expect(ml.mock.calls.map(([metodo]) => metodo)).toEqual(["GET"]);
    expect((await eventos()).at(-1)).toMatchObject({ erro: "item_divergente", resultado_pausa: null });
  });

  it("não começa uma chamada sem orçamento ou com a reserva vencida", async () => {
    await ativar();
    await vender();
    await rodar(Date.now());
    expect(await eventos()).toMatchObject([{ tentativas: 0 }]);
    expect(ml).not.toHaveBeenCalled();

    ml.mockImplementationOnce(async () => {
      await servidor("update eventos_sync set travado_ate = clock_timestamp() where user_id = $1", [vendedor]);
      return remoto("active");
    });
    await rodar();
    expect(ml.mock.calls.map(([metodo]) => metodo)).toEqual(["GET"]);
    expect(await ficha()).toMatchObject([{ pendente: true }]);
  });

  it("esgota as tentativas e mantém a resolução manual disponível", async () => {
    await ativar();
    await vender();
    ml.mockImplementation(() => new Response(null, { status: 503 }));
    for (let tentativa = 1; tentativa <= 5; tentativa += 1) {
      await servidor("update eventos_sync set proxima_tentativa_em = now() where user_id = $1", [vendedor]);
      await rodar();
      expect(await eventos()).toMatchObject([{ tentativas: tentativa, status: tentativa === 5 ? "erro" : "pendente" }]);
    }
    expect(await reservar()).toEqual([]);
    await como("select confirmar_pausa_manual($1)", [anuncio]);
    expect(await ficha()).toMatchObject([{ resultado: "confirmado_manualmente", pendente: false }]);
  });

  it("uma observação recente em revisão barra uma leitura ativa mais antiga", async () => {
    await ativar();
    await vender();
    await rodar();
    const [{ agora }] = await banco.conferir<{ agora: string }>("select clock_timestamp()::text as agora");
    await importar("under_review");
    await importar("active", agora);
    expect(await eventos()).toHaveLength(1);
  });

  it("a observação ativa mais recente abre nova ocorrência e preserva o histórico", async () => {
    await ativar();
    await vender();
    const [{ agora }] = await banco.conferir<{ agora: string }>("select clock_timestamp()::text as agora");
    await rodar();

    await importar("active", agora);
    await importar("under_review");
    expect(await eventos()).toHaveLength(1);
    expect(await estoque()).toMatchObject([{ status: "pausado" }]);

    await importar("active");
    await importar("active");
    expect(await eventos()).toMatchObject([
      { resultado_pausa: "pausado_pelo_pilar", status: "ok" },
      { resultado_pausa: null, status: "pendente" },
    ]);
    expect(await ficha()).toMatchObject([{ pendente: true }]);
  });
});
