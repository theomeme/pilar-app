// @vitest-environment node
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { subirBanco } from "./banco";

let banco: Awaited<ReturnType<typeof subirBanco>>;

beforeAll(async () => { banco = await subirBanco({ permissaoAutomatica: false }); }, 30_000);
afterAll(() => banco.fechar());
beforeEach(() => banco.conferir("delete from auth.users"));

type Id = { id: string };
type Situacao = { evento_id: string; estado: string; acao: boolean; tentar: boolean; reconectar: boolean; ainda_ativo: boolean };
type Reserva = { id: string; reserva: string };
type Trabalho = { evento_id: string; reserva: string; tentativas: number };

async function vendedor() {
  const user = await banco.criarVendedor();
  await banco.conferir("update auth.users set email = 'vendedor@example.test', email_confirmed_at = now() where id = $1", [user]);
  return user;
}

async function venderNoEnjoei(user: string, { ligar = true } = {}) {
  const [{ id: conta }] = await banco.como<Id>(user, `
    insert into contas_canal(user_id, canal, id_externo, access_token_cifrado, refresh_token_cifrado)
    values ($1, 'mercado_livre', '123', 'acesso', 'refresh') returning id`, [user]);
  if (ligar) await banco.como(user, "select configurar_sincronizacao(null, true)");
  await banco.como(user, "select importar_anuncio_mercado_livre($1, 'MLB123', 'https://ml.test/123', 'Jaqueta', 1000, 1, 'ativo')", [conta]);
  const [{ id: anuncio, produto_id: peca }] = await banco.como<Id & { produto_id: string }>(user, "select id, produto_id from anuncios");
  await banco.como(user, "select registrar_venda_manual($1, 'enjoei', 1000)", [peca]);
  return { user, conta, anuncio, peca };
}

async function venderSemConta(user: string) {
  const [{ id: peca }] = await banco.como<Id>(user, "insert into produtos(user_id, titulo) values ($1, '<Vestido>') returning id", [user]);
  const [{ id: anuncio }] = await banco.como<Id>(user,
    "insert into anuncios(user_id, produto_id, canal, url) values ($1, $2, 'enjoei', 'https://enjoei.test/1') returning id", [user, peca]);
  await banco.como(user, "select registrar_venda_manual($1, 'amazon', 1000)", [peca]);
  return { peca, anuncio };
}

const preferencia = (user: string, ligar: boolean) => banco.como(user, "select configurar_alertas_pausa($1)", [ligar]);
const situacoes = (user: string, peca: string) => banco.como<Situacao>(user, "select * from situacoes_pausa(true, null, $1)", [peca]);
const reservarPausa = (user: string, conta: string) => banco.comoServidor<Trabalho>("select * from reservar_pausa($1, $2)", [user, conta]);
const enfileirar = () => banco.comoServidor("select enfileirar_alertas_pausa(true, 40)");
const reservarEmail = () => banco.comoServidor<Reserva>("select * from reservar_alerta_pausa(true)");
const preparar = async (entrega: Reserva, remetente = "Pilar <alertas@pilar.test>") => (await banco.comoServidor<{
  preparo: { estado: string; mensagem?: { from: string; to: string[]; html: string } };
}>("select preparar_alerta_pausa($1, $2, true, 'https://pilar.test', $3) as preparo", [entrega.id, entrega.reserva, remetente]))[0].preparo;

it("da venda no Enjoei à pausa confirmada, registra a resolução, libera o contador e reabre só com leitura mais recente", async () => {
  const user = await vendedor();
  const { conta, peca, anuncio } = await venderNoEnjoei(user);
  const [andamento] = await situacoes(user, peca);
  expect(andamento).toMatchObject({ estado: "andamento", acao: false });
  const [[trabalho], concorrente] = await Promise.all([reservarPausa(user, conta), reservarPausa(user, conta)]);
  expect(concorrente).toEqual([]);
  await expect(banco.como(user, "select confirmar_pausa_manual($1, $2)", [anuncio, trabalho.evento_id])).rejects.toThrow("pausa_em_andamento");
  await banco.comoServidor("select concluir_tentativa_pausa($1, $2, $3, 'pausado', null, 'pausado', now(), null)",
    [user, trabalho.evento_id, trabalho.reserva]);

  expect(await situacoes(user, peca)).toMatchObject([{ evento_id: andamento.evento_id, estado: "pausado", acao: false }]);
  expect(await banco.como(user, "select consultar_sino_pausas(true) as sino"))
    .toMatchObject([{ sino: { total: 0, lista: [], recentes: [{ estado: "pausado" }] } }]);

  await banco.como(user, "select importar_anuncio_mercado_livre($1, 'MLB123', null, 'Jaqueta', 1000, 1, 'ativo', null, now() - interval '1 minute')", [conta]);
  expect(await situacoes(user, peca)).toMatchObject([{ estado: "pausado" }]);
  await banco.como(user, "select importar_anuncio_mercado_livre($1, 'MLB123', null, 'Jaqueta', 1000, 1, 'ativo')", [conta]);
  const [nova] = await situacoes(user, peca);
  expect(nova).toMatchObject({ estado: "andamento" });
  expect(nova.evento_id).not.toBe(andamento.evento_id);
});

it("expõe reconexão em falha de permissão e prepara um e-mail com o link só para o vendedor", async () => {
  const user = await vendedor();
  await preferencia(user, true);
  const { conta, peca, anuncio } = await venderNoEnjoei(user);
  const [trabalho] = await reservarPausa(user, conta);
  await banco.comoServidor("select concluir_tentativa_pausa($1, $2, $3, null, 'reconectar', 'ativo', now(), null)",
    [user, trabalho.evento_id, trabalho.reserva]);

  expect(await situacoes(user, peca)).toMatchObject([{ estado: "conferir", acao: true, reconectar: true, ainda_ativo: true }]);
  await enfileirar();
  const [[entrega], outra] = await Promise.all([reservarEmail(), reservarEmail()]);
  expect(outra).toEqual([]);
  const preparo = await preparar(entrega);
  expect(preparo.mensagem?.html).toContain(`https://pilar.test/pecas/${peca}?pausa=${trabalho.evento_id}`);
  const outro = await vendedor();
  expect(await situacoes(outro, peca)).toEqual([]);
  expect(await banco.como(outro, "select id from eventos_sync where id = $1", [trabalho.evento_id])).toEqual([]);
  await expect(banco.como(outro, "select confirmar_pausa_manual($1, $2)", [anuncio, trabalho.evento_id])).rejects.toThrow("anuncio_indisponivel");
  await expect(banco.como(user, "select mensagem from entregas_alerta_pausa")).rejects.toThrow("permission denied");
  await banco.comoServidor("select finalizar_alerta_pausa($1, $2, 'aceito', null, 'resend-id', null)", [entrega.id, entrega.reserva]);
  await enfileirar();
  expect(await reservarEmail()).toEqual([]);
});

it("Tentar de novo exige confirmação antes do corte e só registra um pedido, sem alterar a venda", async () => {
  const user = await vendedor();
  const { conta, peca } = await venderNoEnjoei(user, { ligar: false });
  await banco.conferir("update eventos_sync set criado_em = now() - interval '1 second' where user_id = $1", [user]);
  await banco.como(user, "select configurar_sincronizacao(null, true)");
  const [aviso] = await situacoes(user, peca);
  expect(aviso).toMatchObject({ estado: "manual", acao: true, tentar: true });
  await expect(banco.como(user, "select tentar_pausa_novamente($1)", [aviso.evento_id])).rejects.toThrow("pausa_indisponivel");
  await banco.como(user, "select tentar_pausa_novamente($1, true)", [aviso.evento_id]);
  await banco.como(user, "select tentar_pausa_novamente($1, true)", [aviso.evento_id]);
  expect(await banco.como(user, "select acao, pausa_origem_id from eventos_sync where acao = 'solicitar_pausa'"))
    .toEqual([{ acao: "solicitar_pausa", pausa_origem_id: aviso.evento_id }]);
  expect(await banco.como(user, "select quantidade from produtos where id = $1", [peca])).toEqual([{ quantidade: 0 }]);
  expect(await banco.como(user, "select quantidade from pedidos")).toEqual([{ quantidade: 1 }]);
  const [trabalho] = await reservarPausa(user, conta);
  expect(trabalho.evento_id).toBe(aviso.evento_id);
});

it("espera dez minutos, respeita a espera do canal e permite reabrir um novo ciclo", async () => {
  const user = await vendedor();
  await preferencia(user, true);
  const { conta, peca } = await venderNoEnjoei(user);
  const [trabalho] = await reservarPausa(user, conta);
  await banco.comoServidor("select concluir_tentativa_pausa($1, $2, $3, null, 'limite', null, null, now() + interval '1 hour')",
    [user, trabalho.evento_id, trabalho.reserva]);
  await enfileirar();
  expect(await reservarEmail()).toEqual([]);
  await banco.conferir("update eventos_sync set criado_em = now() - interval '11 minutes' where id = $1", [trabalho.evento_id]);
  await banco.conferir("update anuncios set status_canal_em = now() - interval '11 minutes' where produto_id = $1", [peca]);
  await banco.conferir("update sincronizacao_conta set pausa_desde = now() - interval '1 hour' where conta_id = $1", [conta]);
  await banco.conferir("update preferencias_notificacao set alertas_pausa_desde = now() - interval '1 hour' where user_id = $1", [user]);
  expect(await situacoes(user, peca)).toMatchObject([{ estado: "conferir", acao: true, tentar: true, ainda_ativo: false }]);
  await banco.como(user, "select tentar_pausa_novamente($1, true)", [trabalho.evento_id]);
  expect(await reservarPausa(user, conta)).toEqual([]);
  await enfileirar();
  const [entrega] = await reservarEmail();
  expect((await preparar(entrega)).mensagem?.html).toContain("A pausa ainda não foi confirmada.");
  await banco.comoServidor("select finalizar_alerta_pausa($1, $2, 'aceito', null, 'resend-id', null)", [entrega.id, entrega.reserva]);
  await banco.como(user, "update produtos set quantidade = 1 where id = $1", [peca]);
  await banco.como(user, "select registrar_venda_manual($1, 'enjoei', 1000)", [peca]);
  expect((await situacoes(user, peca))[0].evento_id).not.toBe(trabalho.evento_id);
});

it.each(["preferência desligada", "resolução manual", "reposição", "troca de endereço"])("cancela antes da chamada após %s", async (motivo) => {
  const user = await vendedor();
  await preferencia(user, true);
  const { peca, anuncio } = await venderSemConta(user);
  await enfileirar();
  const [entrega] = await reservarEmail();
  if (motivo === "preferência desligada") {
    await preferencia(user, false);
    await preferencia(user, true);
  }
  if (motivo === "resolução manual") await banco.como(user, "select confirmar_pausa_manual($1)", [anuncio]);
  if (motivo === "reposição") await banco.como(user, "update produtos set quantidade = 1 where id = $1", [peca]);
  if (motivo === "troca de endereço") await banco.conferir("update auth.users set email = 'novo@example.test' where id = $1", [user]);
  expect(await preparar(entrega)).toEqual({ estado: "cancelado" });
  expect(await banco.conferir("select status, mensagem, destinatario from entregas_alerta_pausa where id = $1", [entrega.id]))
    .toEqual([{ status: "cancelado", mensagem: null, destinatario: null }]);
  expect(await reservarEmail()).toEqual([]);
});

it("mantém o e-mail imutável até aceitar ou expirar e descarta o resultado de uma reserva antiga", async () => {
  const user = await vendedor();
  await preferencia(user, true);
  const { peca } = await venderSemConta(user);
  await enfileirar();
  const [entrega] = await reservarEmail();
  const { mensagem } = await preparar(entrega);
  expect(mensagem?.to).toEqual(["vendedor@example.test"]);
  expect(mensagem?.html).toContain("&lt;Vestido&gt;");
  await banco.como(user, "update produtos set titulo = 'Novo título' where id = $1", [peca]);
  await banco.conferir("update entregas_alerta_pausa set reservada_ate = now() - interval '1 second' where id = $1", [entrega.id]);
  const [retry] = await reservarEmail();
  expect(retry.id).toBe(entrega.id);
  expect(retry.reserva).not.toBe(entrega.reserva);
  expect(await banco.comoServidor("select finalizar_alerta_pausa($1, $2, 'aceito', null, 'antigo', null) as resultado", [entrega.id, entrega.reserva]))
    .toEqual([{ resultado: null }]);
  expect((await preparar(retry, "outro@pilar.test")).mensagem).toEqual(mensagem);
  await banco.comoServidor("select finalizar_alerta_pausa($1, $2, 'pendente', 'resend_429', null, now() + interval '13 hours')", [retry.id, retry.reserva]);
  expect(await banco.conferir("select status, falha, mensagem, destinatario from entregas_alerta_pausa where id = $1", [entrega.id]))
    .toEqual([{ status: "erro", falha: "prazo_expirado", mensagem: null, destinatario: null }]);
});

it("não faz envio retroativo, mas persiste uma ocorrência legada que entrou na janela", async () => {
  const user = await vendedor();
  await venderSemConta(user);
  await preferencia(user, true);
  await enfileirar();
  expect(await reservarEmail()).toEqual([]);

  const [{ id: peca }] = await banco.como<Id>(user, "insert into produtos(user_id, titulo, quantidade) values ($1, 'Bolsa', 0) returning id", [user]);
  await banco.como(user, "insert into anuncios(user_id, produto_id, canal) values ($1, $2, 'enjoei')", [user, peca]);
  expect(await situacoes(user, peca)).toMatchObject([{ evento_id: null, estado: "manual" }]);
  await enfileirar();
  const [entrega] = await reservarEmail();
  expect((await preparar(entrega)).mensagem?.html).toContain("Esta pausa precisa ser feita no canal.");
});

it("descarta a cópia expirada mesmo com os envios desligados pelo ambiente", async () => {
  const user = await vendedor();
  await preferencia(user, true);
  await venderSemConta(user);
  await enfileirar();
  const [entrega] = await reservarEmail();
  expect((await preparar(entrega)).estado).toBe("enviar");
  await banco.conferir(`update entregas_alerta_pausa set reservada_ate = now() - interval '1 second',
    primeira_chamada_em = now() - interval '13 hours' where id = $1`, [entrega.id]);
  const [expirada] = await banco.comoServidor<Reserva>("select * from reservar_alerta_pausa(true, false)");
  expect(await banco.comoServidor("select preparar_alerta_pausa($1, $2, true, '', '', false) as preparo",
    [expirada.id, expirada.reserva])).toEqual([{ preparo: { estado: "erro" } }]);
  expect(await banco.conferir("select status, falha, mensagem, destinatario from entregas_alerta_pausa where id = $1", [entrega.id]))
    .toEqual([{ status: "erro", falha: "prazo_expirado", mensagem: null, destinatario: null }]);
});

it("mostra o anúncio pausado com estoque quando a API confirma durante a reposição", async () => {
  const user = await vendedor();
  const { conta, peca } = await venderNoEnjoei(user);
  const [trabalho] = await reservarPausa(user, conta);
  await banco.como(user, "update produtos set quantidade = 1 where id = $1", [peca]);
  const params = [user, trabalho.evento_id, trabalho.reserva];
  expect(await banco.comoServidor("select pausa_ainda_elegivel($1, $2, $3) as elegivel", params))
    .toEqual([{ elegivel: false }]);
  await banco.comoServidor("select concluir_tentativa_pausa($1, $2, $3, 'pausado', null, 'pausado', now(), null)", params);
  expect(await situacoes(user, peca)).toMatchObject([{ estado: "pausado_com_estoque", acao: false }]);
});

it("a conferência de vendas reabre uma pausa manual e reconhece quando o anúncio já está fora do ar", async () => {
  const user = await vendedor();
  const { conta, peca, anuncio } = await venderNoEnjoei(user, { ligar: false });
  await banco.como(user, "select confirmar_pausa_manual($1)", [anuncio]);
  const [manual] = await situacoes(user, peca);
  expect(manual.estado).toBe("informado");

  await banco.comoServidor("select registrar_leituras_de_pausa($1, $2, array[$3::uuid], 'ativo', clock_timestamp() + interval '1 millisecond')",
    [user, conta, anuncio]);
  const [reaberta] = await situacoes(user, peca);
  expect(reaberta.estado).toBe("manual");
  expect(reaberta.evento_id).not.toBe(manual.evento_id);

  await banco.comoServidor("select registrar_leituras_de_pausa($1, $2, array[$3::uuid], 'encerrado', clock_timestamp() + interval '1 millisecond')",
    [user, conta, anuncio]);
  expect(await situacoes(user, peca)).toMatchObject([{ evento_id: reaberta.evento_id, estado: "fora_do_ar", acao: false }]);
});

it("adia o e-mail já enfileirado se o vendedor reagenda a pausa durante os dez minutos", async () => {
  const user = await vendedor();
  await preferencia(user, true);
  const { conta } = await venderNoEnjoei(user);
  const [trabalho] = await reservarPausa(user, conta);
  await banco.comoServidor("select concluir_tentativa_pausa($1, $2, $3, null, 'temporario', null, null, null)",
    [user, trabalho.evento_id, trabalho.reserva]);
  await enfileirar();
  const [entrega] = await reservarEmail();
  await banco.como(user, "select tentar_pausa_novamente($1)", [trabalho.evento_id]);
  expect(await preparar(entrega)).toBeNull();
  expect(await reservarEmail()).toEqual([]);

  await banco.conferir("update eventos_sync set criado_em = now() - interval '11 minutes' where id = $1", [trabalho.evento_id]);
  await banco.conferir("update preferencias_notificacao set alertas_pausa_desde = now() - interval '1 hour' where user_id = $1", [user]);
  await banco.conferir("update entregas_alerta_pausa set disponivel_em = now() where id = $1", [entrega.id]);
  const [adiada] = await reservarEmail();
  expect(adiada.id).toBe(entrega.id);
  expect((await preparar(adiada)).mensagem?.html).toContain("A pausa ainda não foi confirmada.");
});
