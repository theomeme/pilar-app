import { NextResponse } from "next/server";
import { iguaisEmTempoConstante } from "@/lib/mercado-livre/oauth";
import { processarAlertasPausa } from "@/lib/sincronizacao/alertas-pausa";
import { sincronizacaoConfigurada } from "@/lib/supabase/sincronizacao";
import { processarSincronizacao } from "@/lib/sincronizacao/processar";

export const maxDuration = 60;

/** Chamada pelo agendamento do Supabase, sem sessão. O README explica como agendar. */
export async function POST(request: Request) {
  const segredo = process.env.SYNC_SECRET?.trim();
  if (!segredo) return new NextResponse(null, { status: 404 });

  const autorizacao = request.headers.get("authorization") ?? "";
  if (!iguaisEmTempoConstante(autorizacao, `Bearer ${segredo}`)) {
    return new NextResponse(null, { status: 401 });
  }

  // O cron dá às duas etapas seus próprios orçamentos. Uma falha de envio não
  // impede a pausa nem transforma uma sincronização concluída em erro.
  const sincronizacao = processarSincronizacao();
  const enviarAlertas = process.env.ALERTAS_PAUSA_EMAIL === "1";
  const email = enviarAlertas || sincronizacaoConfigurada()
    ? processarAlertasPausa(enviarAlertas).catch((erro: unknown) => {
      console.error(`Alertas de pausa: ${erro instanceof Error ? erro.name : "desconhecido"}.`);
      return { erro: "falha" };
    })
    : null;
  try {
    const resultado = await sincronizacao;
    const alertasPausa = await email;
    return NextResponse.json(enviarAlertas ? { ...resultado, alertasPausa } : resultado);
  } catch (erro) {
    await email;
    console.error(`Sincronização: não começou (${erro instanceof Error ? erro.message : "desconhecido"}).`);
    return NextResponse.json({ erro: "falha" }, { status: 500 });
  }
}
