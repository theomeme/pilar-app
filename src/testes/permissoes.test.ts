// @vitest-environment node
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { subirBanco } from "./banco";

let banco: Awaited<ReturnType<typeof subirBanco>>;
let ana: string;

beforeAll(async () => {
  banco = await subirBanco({ permissaoAutomatica: false });
}, 30_000);

afterAll(() => banco.fechar());

beforeEach(async () => {
  ana = await banco.criarVendedor();
});

/** Tabelas e views em que o papel pode, ou não pode, fazer alguma das ações. */
const tabelasEmQue = (papel: string, pode: boolean, acoes: string) => banco.conferir(`
  select relname as tabela from pg_class
   where relnamespace = 'public'::regnamespace and relkind in ('r', 'p', 'v', 'm')
     and has_table_privilege($1, oid, $2) = $3`, [papel, acoes, pode]);

it("toda tabela e view abre para o vendedor, também nas próximas migrations", async () => {
  // O controle dos avisos do Mercado Livre fica só com a rotina do servidor.
  expect(await tabelasEmQue("authenticated", false, "select")).toEqual(
    expect.arrayContaining([{ tabela: "controle_aviso_ml" }, { tabela: "entregas_alerta_pausa" }]),
  );
  expect(await tabelasEmQue("authenticated", false, "select")).toHaveLength(2);
});

it("o vendedor e o visitante não leem nem gravam o controle dos avisos", async () => {
  for (const papel of ["authenticated", "anon"]) {
    expect(await banco.conferir(`
      select has_table_privilege($1, 'controle_aviso_ml', 'select, insert, update, delete') as pode`, [papel]))
      .toEqual([{ pode: false }]);
  }
  expect(await banco.conferir(`
    select has_function_privilege('authenticated', 'reservar_aviso_pedido(uuid, text, text)', 'execute') as vendedor,
           has_function_privilege('anon', 'reservar_aviso_pedido(uuid, text, text)', 'execute') as visitante,
           has_function_privilege('service_role', 'reservar_aviso_pedido(uuid, text, text)', 'execute') as servidor`))
    .toEqual([{ vendedor: false, visitante: false, servidor: true }]);
});

it("nenhuma tabela ou view abre para o visitante sem login", async () => {
  expect(await tabelasEmQue("anon", true, "select, insert, update, delete")).toEqual([]);
});

it("função que roda com os poderes de dona do banco não abre para o visitante, também nas próximas migrations", async () => {
  expect(await banco.conferir(`
    select proname as funcao from pg_proc
     where pronamespace = 'public'::regnamespace and prosecdef and has_function_privilege('anon', oid, 'execute')`)).toEqual([]);
});

it.each([
  ["conecta o Mercado Livre", "insert into contas_canal (user_id, canal, id_externo) values (auth.uid(), 'mercado_livre', '1')"],
  ["renova o acesso ao Mercado Livre", "update contas_canal set atualizada_em = now()"],
  ["desconecta o Mercado Livre", "delete from contas_canal"],
  ["cadastra uma peça", "insert into produtos (user_id, titulo) values (auth.uid(), 'Jaqueta')"],
  ["edita uma peça", "update produtos set titulo = 'Jaqueta jeans'"],
  ["exclui uma peça", "delete from produtos"],
  ["põe o link do Enjoei", "insert into anuncios (user_id, canal, url) values (auth.uid(), 'enjoei', 'https://enjoei.test/1')"],
  ["troca o link do Enjoei", "update anuncios set url = 'https://enjoei.test/2'"],
  ["limpa o link do Enjoei", "delete from anuncios"],
])("o vendedor %s", async (_, sql) => {
  await expect(banco.como(ana, sql)).resolves.toBeDefined();
});

it("o vendedor importa do Mercado Livre, vende no Enjoei e confirma a pausa", async () => {
  const [{ id: conta }] = await banco.como<{ id: string }>(ana,
    "insert into contas_canal (user_id, canal, id_externo) values ($1, 'mercado_livre', '1') returning id", [ana]);
  await banco.como(ana, "select importar_anuncio_mercado_livre($1, 'MLB1', 'https://ml.test/MLB1', 'Jaqueta', 10000, 1, 'ativo')", [conta]);
  const estoque = () => banco.como(ana, "select pecas::int, valor_centavos::int from valor_estoque");
  expect(await estoque()).toEqual([{ pecas: 1, valor_centavos: 10000 }]);

  await banco.como(ana, "select registrar_venda_manual(produto_id, 'enjoei', 8990) from anuncios where id_externo = 'MLB1'");

  expect(await estoque()).toEqual([{ pecas: 0, valor_centavos: 0 }]);
  expect(await banco.como(ana, "select bruto_centavos from pedidos")).toEqual([{ bruto_centavos: 8990 }]);

  await banco.como(ana, "select confirmar_pausa_manual(id) from anuncios where id_externo = 'MLB1'");

  expect(await banco.como(ana, "select acao, status from eventos_sync")).toEqual([{ acao: "pausar", status: "ok" }]);
});

it("o vendedor junta duas peças e a venda acompanha", async () => {
  const cadastrar = async () => (await banco.como<{ id: string }>(ana,
    "insert into produtos (user_id, titulo) values ($1, 'Jaqueta') returning id", [ana]))[0].id;
  const [sai, fica] = [await cadastrar(), await cadastrar()];
  await banco.como(ana, "insert into anuncios (user_id, produto_id, canal) values ($1, $2, 'enjoei'), ($1, $3, 'enjoei')", [ana, sai, fica]);
  await banco.como(ana, "select registrar_venda_manual($1, 'enjoei', 8990)", [sai]);

  await banco.como(ana, "select juntar_pecas($1, $2, 0, true)", [sai, fica]);

  expect(await banco.como(ana, "select a.produto_id from pedidos p join anuncios a on a.id = p.anuncio_id"))
    .toEqual([{ produto_id: fica }]);
});
