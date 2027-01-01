// @vitest-environment node
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { subirBanco } from "./banco";

let banco: Awaited<ReturnType<typeof subirBanco>>;
let ana: string;
let beto: string;

beforeAll(async () => {
  banco = await subirBanco({ permissaoAutomatica: false });
}, 30_000);
afterAll(() => banco.fechar());

beforeEach(async () => {
  await banco.conferir("delete from auth.users");
  ana = await banco.criarVendedor();
  beto = await banco.criarVendedor();
});

const reservar = (pedido: string, loja = "1001", vendedor = ana) =>
  banco.comoServidor<{ ok: boolean }>("select reservar_aviso_pedido($1, $2, $3) as ok", [vendedor, loja, pedido]);

it("o mesmo pedido só passa de novo depois de alguns segundos, e a reserva é uma instrução só", async () => {
  expect(await reservar("200")).toEqual([{ ok: true }]);
  expect(await reservar("200")).toEqual([{ ok: false }]);
  expect(await reservar("201")).toEqual([{ ok: true }]);

  await banco.conferir("update controle_aviso_ml set visto_em = now() - interval '16 seconds' where chave = 'pedido:200'");
  expect(await reservar("200")).toEqual([{ ok: true }]);
});

it("o servidor libera um pedido que ainda não foi pago, e o próximo aviso dele passa na hora", async () => {
  await reservar("200");
  await reservar("201");

  await banco.comoServidor(
    "delete from controle_aviso_ml where user_id = $1 and loja_id = '1001' and chave = 'pedido:200'", [ana]);

  expect(await reservar("200")).toEqual([{ ok: true }]);
  expect(await reservar("201")).toEqual([{ ok: false }]);
});

it("duas reservas ao mesmo tempo do mesmo pedido deixam passar uma só", async () => {
  const resultados = await Promise.all([reservar("300"), reservar("300"), reservar("300")]);
  expect(resultados.map(([linha]) => linha.ok).sort()).toEqual([false, false, true]);
});

it("a loja passa no máximo 30 avisos por minuto, mesmo vindos de chamadas separadas", async () => {
  for (let i = 0; i < 30; i++) expect(await reservar(String(400 + i))).toEqual([{ ok: true }]);
  expect(await reservar("999")).toEqual([{ ok: false }]);
  expect(await reservar("500", "2002")).toEqual([{ ok: true }]);
});

it("a reserva apaga o controle com mais de 2 horas", async () => {
  await reservar("200");
  await banco.conferir("update controle_aviso_ml set visto_em = now() - interval '3 hours'");

  await reservar("201");

  expect(await banco.conferir("select chave from controle_aviso_ml where chave like 'pedido:%'")).toEqual([
    { chave: "pedido:201" },
  ]);
  expect(await banco.conferir("select count(*)::int as n from controle_aviso_ml where visto_em < now() - interval '2 hours'"))
    .toEqual([{ n: 0 }]);
});

it("a limpeza de um vendedor não apaga o controle de outro vendedor nem de outra loja", async () => {
  await reservar("200");
  await reservar("200", "2002");
  await reservar("200", "1001", beto);
  await banco.conferir("update controle_aviso_ml set visto_em = now() - interval '3 hours'");

  await reservar("201");

  const antigas = await banco.conferir<{ da_ana: boolean; loja_id: string; chave: string }>(`
    select user_id = $1 as da_ana, loja_id, chave
      from controle_aviso_ml
     where visto_em < now() - interval '2 hours'`, [ana]);
  expect(antigas).toHaveLength(4);
  expect(antigas).toEqual(expect.arrayContaining([
    { da_ana: true, loja_id: "2002", chave: "pedido:200" },
    { da_ana: false, loja_id: "1001", chave: "pedido:200" },
  ]));
  expect(antigas.every((linha) => linha.loja_id !== "1001" || !linha.da_ana)).toBe(true);
});

it("a 0018 pode ser reaplicada e o limite continua valendo", async () => {
  await banco.aplicar("0018_escolha_vendas_baixa.sql");
  expect(await reservar("200")).toEqual([{ ok: true }]);
  expect(await reservar("200")).toEqual([{ ok: false }]);
});
