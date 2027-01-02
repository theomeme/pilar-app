import { URL_API_ML } from "@/lib/mercado-livre/anuncios";
import { obterTokenValido } from "@/lib/mercado-livre/conta";
import { modoSimulado } from "@/lib/mercado-livre/oauth";
import { erroDoBanco } from "./erros";
import type { Etapa } from "./processar";

type Trabalho = { evento_id: string; reserva: string; item: string; loja: string; tentativas: number };
type Observacao = { estado: "ativo" | "pausado" | "encerrado"; instante: string };
type Resultado = {
  resultado?: "pausado" | "fora_do_ar";
  erro?: string;
  observar?: Observacao;
  proxima?: string;
};

const TIMEOUT_MS = 4_000;

function esperar(indice: number, cabecalho: string | null = null) {
  const agora = Date.now();
  const segundos = Number(cabecalho);
  const imposto = cabecalho && Number.isFinite(segundos) ? agora + segundos * 1000 : Date.parse(cabecalho ?? "");
  const intervalo = Math.min(2 ** Math.min(indice, 10) * 30_000, 30 * 60_000);
  return new Date(Math.max(agora + intervalo, Number.isFinite(imposto) ? imposto : 0)).toISOString();
}

async function consultarItem(item: string, token: string, pausar = false) {
  return fetch(`${URL_API_ML}/items/${encodeURIComponent(item)}`, {
    method: pausar ? "PUT" : "GET",
    headers: { Authorization: `Bearer ${token}`, ...(pausar ? { "Content-Type": "application/json" } : {}) },
    body: pausar ? JSON.stringify({ status: "paused" }) : undefined,
    signal: AbortSignal.timeout(TIMEOUT_MS),
    redirect: "error",
    cache: "no-store",
  });
}

async function lerItem(resposta: Response, trabalho: Trabalho): Promise<Observacao | "outro_titular" | null> {
  const instante = new Date().toISOString();
  const item = await resposta.json().catch(() => null);
  if (item?.id !== trabalho.item || item.seller_id == null) return null;
  if (String(item.seller_id) !== trabalho.loja) return "outro_titular";
  const estados = { active: "ativo", paused: "pausado", closed: "encerrado" } as const;
  const estado = typeof item.status === "string" && Object.hasOwn(estados, item.status)
    ? estados[item.status as keyof typeof estados] : null;
  return estado && { estado, instante };
}

function falha(resposta: Response, trabalho: Trabalho): Resultado {
  if (resposta.status === 401 || resposta.status === 403) return { erro: "reconectar" };
  if (resposta.status === 429 || resposta.status >= 500) {
    return { erro: resposta.status === 429 ? "limite" : "temporario", proxima: esperar(trabalho.tentativas, resposta.headers.get("Retry-After")) };
  }
  return { erro: "verificar_no_canal" };
}

async function pausarNoCanal(
  trabalho: Trabalho, token: string, podePausar: () => Promise<boolean>,
): Promise<Resultado> {
  const resposta = await consultarItem(trabalho.item, token);
  if (!resposta.ok) return falha(resposta, trabalho);
  const observar = await lerItem(resposta, trabalho);
  if (observar === "outro_titular") return { erro: observar };
  if (!observar) return { erro: "sem_confirmacao", proxima: esperar(trabalho.tentativas) };
  if (observar.estado !== "ativo") return { resultado: "fora_do_ar", observar };
  if (!(await podePausar())) return { erro: "temporario", proxima: esperar(trabalho.tentativas) };

  const pausa = await consultarItem(trabalho.item, token, true);
  if (!pausa.ok) return { ...falha(pausa, trabalho), observar };
  const confirmacao = await lerItem(pausa, trabalho);
  if (!confirmacao) {
    const conferida = await consultarItem(trabalho.item, token);
    if (conferida.ok) {
      const visto = await lerItem(conferida, trabalho);
      if (visto && visto !== "outro_titular" && visto.estado === "pausado") return { resultado: "pausado", observar: visto };
    } else {
      return falha(conferida, trabalho);
    }
  }
  if (confirmacao === "outro_titular") return { erro: confirmacao };
  if (confirmacao?.estado === "pausado") return { resultado: "pausado", observar: confirmacao };
  // Uma resposta ambígua é conferida com GET na próxima tentativa.
  return { erro: "sem_confirmacao", proxima: esperar(trabalho.tentativas) };
}

export const processarPausas: Etapa = async (supabase, conta, prazo) => {
  for (let i = 0; i < 8 && Date.now() < prazo; i += 1) {
    const { data, error } = await supabase.rpc("reservar_pausa", {
      p_user_id: conta.user_id, p_conta_id: conta.conta_id,
    });
    if (error) throw erroDoBanco(error);
    const trabalho = (data as Trabalho[] | null)?.[0];
    if (!trabalho) return;

    const reserva = { p_user_id: conta.user_id, p_evento_id: trabalho.evento_id, p_reserva: trabalho.reserva };
    const podePausar = async () => {
      const { data, error } = await supabase.rpc("pausa_ainda_elegivel", reserva);
      if (error) throw erroDoBanco(error);
      return data === true;
    };
    let resultado: Resultado;
    try {
      const token = await obterTokenValido(supabase, conta.user_id);
      if (!token.ok || token.contaId !== conta.conta_id || token.idExterno !== trabalho.loja) {
        resultado = { erro: "reconectar" };
      } else if (modoSimulado()) {
        resultado = await podePausar()
          ? { resultado: "pausado", observar: { estado: "pausado", instante: new Date().toISOString() } }
          : { erro: "temporario", proxima: esperar(trabalho.tentativas) };
      } else {
        resultado = await pausarNoCanal(trabalho, token.accessToken, podePausar);
      }
    } catch {
      resultado = { erro: "temporario", proxima: esperar(trabalho.tentativas) };
    }
    const { error: erroFinal } = await supabase.rpc("concluir_tentativa_pausa", {
      ...reserva, p_resultado: resultado.resultado ?? null, p_erro: resultado.erro ?? null,
      p_status_canal: resultado.observar?.estado ?? null, p_observado_em: resultado.observar?.instante ?? null,
      p_proxima: resultado.proxima ?? null,
    });
    if (erroFinal) throw erroDoBanco(erroFinal);
  }
};
