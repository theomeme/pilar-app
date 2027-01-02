import { createClienteSincronizacao } from "@/lib/supabase/sincronizacao";
import { origemDoSite } from "@/lib/url-retorno-auth";
import { erroDoBanco } from "./erros";
import { sincronizacaoLiberada } from "./opcoes";

const ORCAMENTO_MS = 12_000;
const TIMEOUT_MS = 4_000;
const LIMITE = 10;

type Reserva = { id: string; reserva: string };
type Preparacao =
  | { estado: "cancelado" | "erro" }
  | { estado: "enviar"; mensagem: { from: string; to: string[]; subject: string; html: string; text: string }; tentativas: number };
type Resultado = { status: "aceito" | "pendente" | "erro"; codigo?: string; id?: string; proxima?: string };

function retentar(codigo: string, tentativas: number, retryAfter?: string | null): Resultado {
  const agora = Date.now();
  const imposto = retryAfter && /^\d+$/.test(retryAfter) ? agora + Number(retryAfter) * 1000 : Date.parse(retryAfter ?? "");
  const espera = Math.min(2 ** Math.min(tentativas, 10) * 30_000, 30 * 60_000);
  return { status: "pendente", codigo, proxima: new Date(Math.max(agora + espera, Number.isFinite(imposto) ? imposto : 0)).toISOString() };
}

async function enviarAoResend(chave: string, id: string, { mensagem, tentativas }: Extract<Preparacao, { estado: "enviar" }>): Promise<Resultado> {
  try {
    const resposta = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${chave}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `alerta-pausa/${id}`,
      },
      body: JSON.stringify(mensagem),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "error",
    });
    if (resposta.ok) {
      const corpo = await resposta.json();
      if (typeof corpo?.id === "string" && corpo.id) return { status: "aceito", id: corpo.id };
      return retentar("resend_sem_id", tentativas);
    }
    const codigo = `resend_${resposta.status}`;
    if (resposta.status === 409) {
      const corpo = await resposta.json().catch(() => null);
      if (corpo?.name === "concurrent_idempotent_requests") return retentar(codigo, tentativas);
    }
    if (resposta.status === 429 || resposta.status >= 500) return retentar(codigo, tentativas, resposta.headers.get("Retry-After"));
    return { status: "erro", codigo };
  } catch {
    return retentar("resend_sem_resposta", tentativas);
  }
}

export async function processarAlertasPausa(enviar = true) {
  const inicio = Date.now();
  const supabase = createClienteSincronizacao();
  const automatica = sincronizacaoLiberada("pausa");
  if (enviar) {
    const { error } = await supabase.rpc("enfileirar_alertas_pausa", { p_automatica: automatica, p_limite: 40 });
    if (error) throw erroDoBanco(error);
  }

  const chave = process.env.RESEND_API_KEY?.trim() ?? "";
  const remetente = process.env.ALERTAS_PAUSA_REMETENTE?.trim() ?? "";
  const origem = enviar ? new URL(origemDoSite()).origin : "";
  if (enviar && (!chave || !remetente)) throw new Error("configuracao_alertas_incompleta");

  for (let i = 0; i < LIMITE && Date.now() + TIMEOUT_MS < inicio + ORCAMENTO_MS; i += 1) {
    const { data: fila, error } = await supabase.rpc("reservar_alerta_pausa", { p_automatica: automatica, p_enviar: enviar });
    if (error) throw erroDoBanco(error);
    const entrega = (fila as Reserva[] | null)?.[0];
    if (!entrega) break;

    const reserva = { p_id: entrega.id, p_reserva: entrega.reserva };
    const { data, error: erroPreparo } = await supabase.rpc("preparar_alerta_pausa", {
      ...reserva, p_automatica: automatica, p_origem: origem, p_remetente: remetente, p_enviar: enviar,
    });
    if (erroPreparo) throw erroDoBanco(erroPreparo);
    const preparo = data as Preparacao | null;
    if (!enviar || preparo?.estado !== "enviar") continue;

    const resultado = await enviarAoResend(chave, entrega.id, preparo);
    const { error: erroFinal } = await supabase.rpc("finalizar_alerta_pausa", {
      ...reserva, p_status: resultado.status, p_falha: resultado.codigo ?? null,
      p_resend_id: resultado.id ?? null, p_proxima: resultado.proxima ?? null,
    });
    if (erroFinal) throw erroDoBanco(erroFinal);
  }
  if (!enviar) return null;
  const { data: resumo, error: erroResumo } = await supabase.rpc("resumo_alertas_pausa");
  if (erroResumo) throw erroDoBanco(erroResumo);
  return resumo;
}
