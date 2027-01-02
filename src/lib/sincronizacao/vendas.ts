import { buscarDetalhesAnuncios } from "@/lib/mercado-livre/anuncios";
import { obterTokenValido } from "@/lib/mercado-livre/conta";
import { ErroMercadoLivre } from "@/lib/mercado-livre/oauth";
import { buscarPedido, listarPedidosAtualizados, type PedidoMl } from "@/lib/mercado-livre/pedidos";
import { createClienteSincronizacao, type ClienteSincronizacao } from "@/lib/supabase/sincronizacao";
import { codigoDoErro, erroDoBanco } from "./erros";
import { sincronizacaoLiberada } from "./opcoes";
import type { ContaSincronizada } from "./processar";

const HORA_MS = 60 * 60 * 1000;
const JANELA_MS = 6 * HORA_MS;
// Cada conferência volta um pouco, para o pedido que o Mercado Livre demorou a listar. Ler de novo
// não desconta de novo: quem garante isso é registrar_venda_mercado_livre.
const SOBREPOSICAO_MS = 2 * HORA_MS;
const ESPERA_SEM_ACESSO_MS = HORA_MS;
const CHAMADAS_POR_VEZ = 10;
const ANUNCIOS_POR_CONFERENCIA = 100;

type Conta = Pick<ContaSincronizada, "conta_id" | "user_id"> & Partial<Pick<ContaSincronizada, "vendas_conferidas_em" | "vendas_desde">>;

async function emLotes<T, R>(lista: T[], tarefa: (item: T) => Promise<R>): Promise<R[]> {
  const resultados: R[] = [];
  for (let i = 0; i < lista.length; i += CHAMADAS_POR_VEZ) {
    resultados.push(...(await Promise.all(lista.slice(i, i + CHAMADAS_POR_VEZ).map(tarefa))));
  }
  return resultados;
}

async function chamar(supabase: ClienteSincronizacao, funcao: string, parametros: object): Promise<string> {
  const { data, error } = await supabase.rpc(funcao, parametros);
  if (error) throw erroDoBanco(error);
  return data;
}

/** Devolve o que aconteceu com cada item, nas palavras de `registrar_venda_mercado_livre`. */
async function registrarPedido(
  supabase: ClienteSincronizacao,
  conta: Conta,
  lojaId: string,
  pedido: PedidoMl,
): Promise<string[]> {
  if (pedido.vendedorId !== lojaId) throw new ErroMercadoLivre("outro_vendedor");

  if (pedido.situacao === "cancelado") {
    await chamar(supabase, "marcar_venda_cancelada", { p_user_id: conta.user_id, p_pedido_externo: pedido.id });
  }
  if (pedido.situacao !== "pago") return [];

  const resultados: string[] = [];
  for (const item of pedido.itens) {
    resultados.push(await chamar(supabase, "registrar_venda_mercado_livre", {
      p_user_id: conta.user_id,
      p_conta_id: conta.conta_id,
      p_pedido_externo: pedido.id,
      p_item_externo: item.itemId,
      p_quantidade: item.quantidade,
      p_bruto_centavos: item.brutoCentavos,
      p_vendido_em: pedido.fechadoEm,
    }));
  }
  return resultados;
}

/**
 * O Mercado Livre costuma pausar sozinho o anúncio que vendeu a última unidade. Sem trazer esse
 * status, o sino pediria para pausar um anúncio que já saiu do ar.
 *
 * Devolve as peças sem estoque que continuam à venda.
 */
async function atualizarAnunciosSemEstoque(
  supabase: ClienteSincronizacao,
  { user_id: userId, conta_id: contaId }: Conta,
  accessToken: string,
): Promise<string[]> {
  const { data: anuncios, error } = await supabase
    .from("anuncios")
    .select("id, id_externo, produto_id, produtos!inner(atualizado_em)")
    .eq("user_id", userId)
    .eq("conta_id", contaId)
    .eq("canal", "mercado_livre")
    .eq("produtos.quantidade", 0)
    .order("status")
    .order("produtos(atualizado_em)", { ascending: false })
    .limit(ANUNCIOS_POR_CONFERENCIA)
    .overrideTypes<{ id: string; id_externo: string; produto_id: string }[], { merge: false }>();
  if (error) throw erroDoBanco(error);
  if (anuncios.length === 0) return [];

  const observadoEm = new Date().toISOString();
  const noCanal = await buscarDetalhesAnuncios(anuncios.map(({ id_externo }) => id_externo), accessToken);
  const comStatus = (status: string) => {
    const ids = new Set(noCanal.filter((anuncio) => anuncio.statusConfirmado && anuncio.status === status).map(({ id }) => id));
    return anuncios.filter(({ id_externo }) => ids.has(id_externo));
  };

  for (const status of ["ativo", "pausado", "encerrado"]) {
    const ids = comStatus(status).map(({ id }) => id);
    if (ids.length === 0) continue;
    await chamar(supabase, "registrar_leituras_de_pausa", {
      p_user_id: userId, p_conta_id: contaId, p_anuncios: ids, p_status: status, p_observado_em: observadoEm,
    });
  }
  return [...new Set(comStatus("ativo").map(({ produto_id }) => produto_id))];
}

/** O anúncio mais antigo no Pilar: nenhuma venda antes dele baixa o estoque. */
async function primeiraImportacao(supabase: ClienteSincronizacao, userId: string): Promise<number> {
  const { data, error } = await supabase
    .from("anuncios")
    .select("criado_em")
    .eq("user_id", userId)
    .eq("canal", "mercado_livre")
    .order("criado_em")
    .limit(1)
    .maybeSingle();
  if (error) throw erroDoBanco(error);
  return data ? Date.parse(data.criado_em) : Date.now();
}

async function gravarConferencia(
  supabase: ClienteSincronizacao,
  conta: Conta,
  campos: { vendas_conferidas_em?: string; ultimo_erro: string | null },
): Promise<boolean> {
  let consulta = supabase
    .from("sincronizacao_conta")
    .update({ ...campos, atualizada_em: new Date().toISOString() })
    .eq("conta_id", conta.conta_id)
    .eq("user_id", conta.user_id)
    // Trocar de loja desliga a opção: o que valia para a loja anterior não pode valer para a nova.
    .eq("vendas_ativas", true);
  // Uma conferência que começou antes de desligar não pode gravar por cima do ponto novo.
  consulta = conta.vendas_conferidas_em
    ? consulta.eq("vendas_conferidas_em", conta.vendas_conferidas_em)
    : consulta.is("vendas_conferidas_em", null);
  consulta = conta.vendas_desde
    ? consulta.eq("vendas_desde", conta.vendas_desde)
    : consulta.is("vendas_desde", null);
  const { data, error } = await consulta.select("conta_id");
  if (error) throw erroDoBanco(error);
  if (!data?.length) return false;
  if (campos.vendas_conferidas_em) conta.vendas_conferidas_em = campos.vendas_conferidas_em;
  return true;
}

/**
 * Lê os pedidos por janelas de tempo, da mais antiga até agora, e guarda até onde chegou a cada
 * janela que deu certo. Se o prazo acabar no meio, a próxima execução continua dali.
 */
async function conferirVendas(
  supabase: ClienteSincronizacao,
  conta: ContaSincronizada,
  prazo: number,
  vendaSimuladaEm?: string | null,
): Promise<"descontada" | "ja_descontada" | "ignorada" | "ausente" | undefined> {
  const acesso = await obterTokenValido(supabase, conta.user_id);
  if (!acesso.ok) throw new ErroMercadoLivre("reconectar");

  const inicio = conta.vendas_conferidas_em
    ? Date.parse(conta.vendas_conferidas_em)
    : conta.vendas_desde
      ? Date.parse(conta.vendas_desde)
      : await primeiraImportacao(supabase, conta.user_id);
  // Horas cheias, porque o Mercado Livre ignora os minutos do filtro.
  let de = Math.floor((inicio - SOBREPOSICAO_MS) / HORA_MS) * HORA_MS;
  let ilegiveis = 0;
  let vendaSimulada: "descontada" | "ja_descontada" | "ignorada" | "ausente" | undefined = vendaSimuladaEm ? "ausente" : undefined;

  while (Date.now() < prazo) {
    const agora = Date.now();
    const ate = de + JANELA_MS < agora ? de + JANELA_MS : null;
    const lidos = await listarPedidosAtualizados(
      acesso.idExterno, new Date(de), ate ? new Date(ate) : null, acesso.accessToken, vendaSimuladaEm,
    );
    const pedidos = lidos.filter((pedido) => pedido !== null);
    ilegiveis += lidos.length - pedidos.length;

    const resultados = await emLotes(pedidos, (pedido) => registrarPedido(supabase, conta, acesso.idExterno, pedido));
    if (vendaSimuladaEm && pedidos.some((pedido) => pedido.id === vendaSimuladaEm)) {
      const itens = resultados.flat();
      vendaSimulada = itens.some((item) => item === "baixada" || item === "sem_estoque")
        ? "descontada"
        : itens.includes("repetida") ? "ja_descontada" : "ignorada";
    }
    // O vendedor desligou no meio: esta janela não contou, e precisa ser lida de novo quando ele ligar.
    if (resultados.flat().includes("desligada")) return vendaSimulada;

    // Um pedido ilegível pode ser uma venda. A conferência não passa dele, para o erro continuar na
    // tela, mas as janelas seguintes ainda são lidas e descontam o estoque.
    if (ilegiveis === 0) {
      const gravou = await gravarConferencia(supabase, conta, {
        vendas_conferidas_em: new Date(ate ?? agora).toISOString(),
        ultimo_erro: null,
      });
      if (!gravou) return vendaSimulada;
    }

    if (!ate) {
      const aVenda = await atualizarAnunciosSemEstoque(supabase, conta, acesso.accessToken);
      await emLotes(aVenda, (peca) => chamar(supabase, "agendar_pausas", { p_user_id: conta.user_id, p_produto_id: peca }));
      break;
    }
    de = ate;
  }

  if (ilegiveis > 0) throw new ErroMercadoLivre("pedido_ilegivel");
  return vendaSimulada;
}

/**
 * Baixa no estoque as vendas do Mercado Livre. É a rede de segurança dos avisos, que podem se
 * perder, e conta também as vendas feitas desde a importação, antes de o vendedor ligar a opção.
 */
export async function processarVendas(
  supabase: ClienteSincronizacao,
  conta: ContaSincronizada,
  prazo: number,
  vendaSimuladaEm?: string | null,
) {
  // Sem acesso, insistir a cada 5 minutos não resolve. Reconectar a conta limpa o erro.
  const semAcesso = conta.ultimo_erro === "sem_permissao" || conta.ultimo_erro === "reconectar";
  if (semAcesso && Date.now() - Date.parse(conta.atualizada_em) < ESPERA_SEM_ACESSO_MS) return;

  try {
    return await conferirVendas(supabase, conta, prazo, vendaSimuladaEm);
  } catch (erro) {
    // Se nem isto grava, o banco está fora, e o erro que importa é o primeiro.
    await gravarConferencia(supabase, conta, { ultimo_erro: codigoDoErro(erro) }).catch(() => {});
    throw erro;
  }
}

/** Depois de a reserva recusar, diz se o pedido se repetiu ou se a loja passou do limite do minuto. */
async function motivoDoDescarte(supabase: ClienteSincronizacao, userId: string, lojaId: string, pedidoId: string) {
  const minuto = new Date();
  minuto.setUTCSeconds(0, 0);
  const chaveMinuto = `minuto:${minuto.toISOString().slice(0, 19)}`;
  const { data, error } = await supabase
    .from("controle_aviso_ml")
    .select("chave, visto_em, quantidade")
    .eq("user_id", userId)
    .eq("loja_id", lojaId)
    .in("chave", [`pedido:${pedidoId}`, chaveMinuto]);
  if (error) return "limite";
  const pedido = data?.find((linha) => linha.chave === `pedido:${pedidoId}`);
  const minutoDaLoja = data?.find((linha) => linha.chave === chaveMinuto);
  // A recusa por pedido repetido não mexe no horário. A do limite grava o pedido e deixa o minuto em 30.
  const acabouDeGravar = pedido && Date.now() - Date.parse(pedido.visto_em) < 2_000;
  return acabouDeGravar && (minutoDaLoja?.quantidade ?? 0) >= 30 ? "limite da loja" : "pedido repetido";
}

/**
 * Só o pedido já resolvido segura os próximos avisos dele. O primeiro aviso pode vir antes do
 * pagamento, e o do pagamento, segundos depois: se contasse como repetido, a venda esperaria a
 * conferência.
 */
async function liberarAviso(supabase: ClienteSincronizacao, userId: string, lojaId: string, pedidoId: string) {
  const { error } = await supabase
    .from("controle_aviso_ml")
    .delete()
    .eq("user_id", userId)
    .eq("loja_id", lojaId)
    .eq("chave", `pedido:${pedidoId}`);
  // O pedido segue o mesmo caminho. Só o código vai ao log: a mensagem pode trazer dado pessoal.
  if (error) {
    console.error(
      `Sincronização: não foi possível liberar o aviso do pedido ${pedidoId} da loja ${lojaId} (${error.code || "sem_resposta"}).`,
    );
  }
}

/**
 * Processa um pedido só, na hora: o do aviso do Mercado Livre ou o da venda simulada. O que falhar
 * aqui a conferência recupera, e por isso o erro só vai para o log. A exceção é a conta que precisa
 * reconectar, porque isso não depende do pedido que veio no aviso.
 *
 * Com `lojaId` pode haver mais de uma conta: dois vendedores do Pilar podem ter a mesma loja.
 */
export async function processarPedido(pedidoId: string, de: { lojaId: string } | { userId: string }) {
  const resultado = { vendas: 0, falhas: 0 };
  if (!sincronizacaoLiberada("vendas")) return resultado;

  const supabase = createClienteSincronizacao();
  const consulta = supabase
    .from("sincronizacao_conta")
    .select("conta_id, user_id, contas_canal!inner(id_externo)")
    .eq("vendas_ativas", true)
    .eq("contas_canal.canal", "mercado_livre");
  const { data: contas, error } = await ("lojaId" in de
    ? consulta.eq("contas_canal.id_externo", de.lojaId)
    : consulta.eq("user_id", de.userId));
  if (error) throw erroDoBanco(error);

  for (const conta of contas) {
    let resolvido = false;
    try {
      // O aviso não é assinado. O limite fica no banco, porque cada instância tem a própria memória.
      if ("lojaId" in de) {
        const { data: reservou, error: erroReserva } = await supabase.rpc("reservar_aviso_pedido", {
          p_user_id: conta.user_id,
          p_loja_id: de.lojaId,
          p_pedido_id: pedidoId,
        });
        if (erroReserva) throw erroDoBanco(erroReserva);
        if (!reservou) {
          const motivo = await motivoDoDescarte(supabase, conta.user_id, de.lojaId, pedidoId);
          console.error(`Sincronização: aviso do pedido ${pedidoId} da loja ${de.lojaId} descartado (${motivo}).`);
          if (motivo === "limite da loja") await liberarAviso(supabase, conta.user_id, de.lojaId, pedidoId);
          continue;
        }
      }

      const acesso = await obterTokenValido(supabase, conta.user_id);
      if (!acesso.ok) throw new ErroMercadoLivre("reconectar");

      const pedido = await buscarPedido(pedidoId, acesso.accessToken);
      const itens = await registrarPedido(supabase, conta, acesso.idExterno, pedido);
      resolvido = pedido.situacao !== "outra";
      const vendas = itens.filter((item) => item === "baixada" || item === "sem_estoque").length;
      resultado.vendas += vendas;
      if (vendas > 0) await atualizarAnunciosSemEstoque(supabase, conta, acesso.accessToken);
    } catch (erro) {
      resultado.falhas += 1;
      const codigo = codigoDoErro(erro);
      // sem_permissao não entra: o Mercado Livre pode responder assim a um aviso falso, com o pedido de
      // outra loja, e gravar isso pararia a conferência por uma hora. Se faltar mesmo, ela descobre.
      if (codigo === "reconectar") {
        await supabase
          .from("sincronizacao_conta")
          .update({ ultimo_erro: codigo, atualizada_em: new Date().toISOString() })
          .eq("conta_id", conta.conta_id)
          .eq("user_id", conta.user_id);
      }
      console.error(`Sincronização: pedido ${pedidoId} da conta ${conta.conta_id} falhou (${codigo}).`);
    }
    if ("lojaId" in de && !resolvido) await liberarAviso(supabase, conta.user_id, de.lojaId, pedidoId);
  }
  return resultado;
}
