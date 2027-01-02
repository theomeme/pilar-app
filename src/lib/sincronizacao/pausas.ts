import { URL_API_ML } from "@/lib/mercado-livre/anuncios";
import { obterTokenValido } from "@/lib/mercado-livre/conta";
import { anuncioSimulado } from "@/lib/mercado-livre/mock";
import { ErroMercadoLivre, modoSimulado } from "@/lib/mercado-livre/oauth";
import type { ClienteSincronizacao } from "@/lib/supabase/sincronizacao";
import { erroDoBanco } from "./erros";
import { sincronizacaoLiberada } from "./opcoes";
import type { ContaSincronizada, Etapa } from "./processar";

type Reserva = {
  id: string;
  reserva_id: string;
  versao_estoque: string;
  travado_ate: string;
  tentativas: number;
  item_pausa_id: string;
  loja_pausa_id: string;
  criado_em: string;
};

type Resposta = { status: string; observadoEm: string };
type Resultado = {
  p_resultado?: "obsoleta" | "ja_fora_do_ar" | "pausado_pelo_pilar";
  p_status_remoto?: "pausado" | "encerrado";
  p_observado_em?: string;
  p_erro?: string;
  p_tentar_em?: string;
};

type Checagem = { decisao: "prosseguir" | "manual" | "obsoleta" | "reconectar"; observado_em: string };

const INTERVALOS = [5, 10, 20, 40].map((minutos) => minutos * 60_000);
const TEMPO_HTTP_MS = 6_000;
const FOLGA_BANCO_MS = 1_000;

class ErroPausa extends Error {
  constructor(readonly codigo: string, readonly temporario = false, readonly tentarApos = 0) {
    super(codigo);
  }
}

function retryAfter(valor: string | null): number {
  if (!valor) return 0;
  if (/^\d+$/.test(valor)) {
    const instante = Date.now() + Number(valor) * 1000;
    return instante <= 8.64e15 ? instante : 0;
  }
  return Date.parse(valor) || 0;
}

async function chamarItem(
  reserva: Reserva, acesso: string, metodo: "GET" | "PUT", prazo: number, observadoEm: string,
): Promise<Resposta> {
  const tempo = Math.min(TEMPO_HTTP_MS, prazo - Date.now());
  if (tempo <= 0) throw new ErroPausa("prazo");

  let resposta: Response;
  if (modoSimulado()) {
    const item = anuncioSimulado(reserva.item_pausa_id, metodo === "PUT");
    resposta = item ? Response.json(item) : new Response(null, { status: 404 });
  } else {
    try {
      resposta = await fetch(`${URL_API_ML}/items/${encodeURIComponent(reserva.item_pausa_id)}`, {
        method: metodo,
        headers: { authorization: `Bearer ${acesso}`, accept: "application/json", "content-type": "application/json" },
        body: metodo === "PUT" ? JSON.stringify({ status: "paused" }) : undefined,
        signal: AbortSignal.timeout(tempo),
        cache: "no-store",
        redirect: "error",
      });
    } catch (erro) {
      const timeout = erro instanceof Error && ["AbortError", "TimeoutError"].includes(erro.name);
      throw new ErroPausa(timeout ? "tempo_api" : "rede", true);
    }
  }

  if (!resposta.ok) {
    const temporario = resposta.status === 429 || resposta.status >= 500;
    throw new ErroPausa(`ml_${resposta.status}`, temporario, retryAfter(resposta.headers.get("retry-after")));
  }
  let dados: { id?: unknown; seller_id?: unknown; status?: unknown } | null;
  try {
    dados = await resposta.json();
  } catch {
    throw new ErroPausa("resposta_inconclusiva", true);
  }
  if (dados?.id == null || dados.seller_id == null || typeof dados.status !== "string") {
    throw new ErroPausa("resposta_inconclusiva", true);
  }
  if (dados.id !== reserva.item_pausa_id || String(dados.seller_id) !== reserva.loja_pausa_id) {
    throw new ErroPausa("item_divergente");
  }
  return { status: dados.status, observadoEm };
}

function reagendar(reserva: Reserva, erro: ErroPausa): Resultado {
  const atraso = INTERVALOS[reserva.tentativas];
  const tentarEm = erro.temporario && atraso
    ? new Date(Math.max(erro.tentarApos, Date.now() + atraso * (1 + Math.random() * 0.2))).toISOString()
    : undefined;
  return { p_erro: erro.codigo, p_tentar_em: tentarEm };
}

function foraDoAr(resposta: Resposta): Resultado | null {
  const status = resposta.status === "paused" ? "pausado" : resposta.status === "closed" ? "encerrado" : null;
  return status && { p_resultado: "ja_fora_do_ar", p_status_remoto: status, p_observado_em: resposta.observadoEm };
}

async function processarReserva(
  supabase: ClienteSincronizacao, conta: ContaSincronizada, reserva: Reserva, prazoRota: number,
) {
  const prazo = Math.min(prazoRota, Date.parse(reserva.travado_ate)) - FOLGA_BANCO_MS;
  const chave = {
    p_user_id: conta.user_id,
    p_conta_id: conta.conta_id,
    p_evento_id: reserva.id,
    p_reserva_id: reserva.reserva_id,
    p_versao: reserva.versao_estoque,
  };

  async function conferir(p_etapa: "consultar" | "reler" | "escrever"): Promise<Checagem> {
    if (Date.now() >= prazo) throw new ErroPausa("prazo");
    const { data, error } = await supabase.rpc("conferir_reserva_pausa", { ...chave, p_etapa });
    if (error) throw erroDoBanco(error);
    const [checagem]: Checagem[] = data ?? [];
    if (!checagem) throw new ErroPausa("prazo");
    return checagem;
  }

  function interrupcao(checagem: Checagem): Resultado | null {
    if (checagem.decisao === "prosseguir") return null;
    if (checagem.decisao === "obsoleta") return { p_resultado: "obsoleta" };
    return { p_erro: checagem.decisao };
  }

  const contaEsperada = { contaId: conta.conta_id, idExterno: reserva.loja_pausa_id };

  async function token(acessoRecusado?: string) {
    let acesso: Awaited<ReturnType<typeof obterTokenValido>>;
    try {
      acesso = await obterTokenValido(supabase, conta.user_id, { prazo, contaEsperada, acessoRecusado });
    } catch (erro) {
      if (erro instanceof ErroMercadoLivre && erro.codigo === "prazo") throw new ErroPausa("prazo");
      throw new ErroPausa("falha_sessao", true);
    }
    if (!acesso.ok) throw new ErroPausa("reconectar");
    if (acesso.contaId !== contaEsperada.contaId || acesso.idExterno !== contaEsperada.idExterno) {
      throw new ErroPausa("loja_divergente");
    }
    return acesso.accessToken;
  }

  async function executar(): Promise<Resultado> {
    const inicial = await conferir("consultar");
    const interrompida = interrupcao(inicial);
    if (interrompida) return interrompida;

    let acesso = await token();
    let consulta: Resposta;
    const leitura = await conferir("reler");
    const interrompidaNaLeitura = interrupcao(leitura);
    if (interrompidaNaLeitura) return interrompidaNaLeitura;
    try {
      consulta = await chamarItem(reserva, acesso, "GET", prazo, leitura.observado_em);
    } catch (erro) {
      if (!(erro instanceof ErroPausa) || erro.codigo !== "ml_401") throw erro;
      acesso = await token(acesso);
      const novaLeitura = await conferir("reler");
      const interrompidaNaReleitura = interrupcao(novaLeitura);
      if (interrompidaNaReleitura) return interrompidaNaReleitura;
      consulta = await chamarItem(reserva, acesso, "GET", prazo, novaLeitura.observado_em);
    }

    const confirmada = foraDoAr(consulta);
    if (confirmada) return confirmada;
    if (consulta.status !== "active") throw new ErroPausa("estado_remoto", true);
    if (reserva.tentativas >= INTERVALOS.length + 1) throw new ErroPausa("limite_tentativas");
    if (!sincronizacaoLiberada("pausa")) return { p_erro: "manual" };

    const escrita = await conferir("escrever");
    const interrompidaNaEscrita = interrupcao(escrita);
    if (interrompidaNaEscrita) return interrompidaNaEscrita;
    if (!sincronizacaoLiberada("pausa")) return { p_erro: "manual" };

    try {
      const resposta = await chamarItem(reserva, acesso, "PUT", prazo, escrita.observado_em);
      if (resposta.status === "paused") {
        return { p_resultado: "pausado_pelo_pilar", p_status_remoto: "pausado", p_observado_em: resposta.observadoEm };
      }
    } catch (erro) {
      if (!(erro instanceof ErroPausa)) throw erro;
      if (erro.codigo === "ml_401") acesso = await token(acesso);
      else if (!["resposta_inconclusiva", "item_divergente"].includes(erro.codigo)) throw erro;
    }

    // Uma resposta sem identidade ou confirmação pede nova leitura. Uma escrita
    // que se perdeu na rede também será verificada por GET na próxima tentativa.
    const verificacao = await conferir("reler");
    const interrompidaNaVerificacao = interrupcao(verificacao);
    if (interrompidaNaVerificacao) return interrompidaNaVerificacao;
    const resposta = await chamarItem(reserva, acesso, "GET", prazo, verificacao.observado_em);
    return foraDoAr(resposta) ?? reagendar(reserva, new ErroPausa("resposta_inconclusiva", true));
  }

  let resultado: Resultado;
  try {
    resultado = await executar();
  } catch (erro) {
    if (!(erro instanceof ErroPausa)) throw erro;
    if (erro.codigo === "prazo") return;
    resultado = reagendar(reserva, erro);
  }

  const { data, error } = await supabase.rpc("finalizar_reserva_pausa", { ...chave, ...resultado });
  if (error) throw erroDoBanco(error);
  if (data) {
    console.info("Sincronização: pausa", {
      resultado: resultado.p_resultado ?? resultado.p_erro,
      reagendada: Boolean(resultado.p_tentar_em),
      idadeMs: Date.now() - Date.parse(reserva.criado_em),
    });
  }
}

export const processarPausas: Etapa = async (supabase, conta, prazo) => {
  if (Date.now() + FOLGA_BANCO_MS >= prazo) return;

  const { data, error } = await supabase.rpc("reservar_pausas", {
    p_user_id: conta.user_id,
    p_conta_id: conta.conta_id,
  });
  if (error) throw erroDoBanco(error);
  const reservas: Reserva[] = data ?? [];
  const resultados = await Promise.allSettled(reservas.map((reserva) => processarReserva(supabase, conta, reserva, prazo)));
  const falha = resultados.find((resultado) => resultado.status === "rejected");
  if (falha) throw falha.reason;
};
