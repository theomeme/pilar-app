import { NextResponse } from "next/server";
import { iguaisEmTempoConstante } from "@/lib/mercado-livre/oauth";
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

  try {
    return NextResponse.json(await processarSincronizacao());
  } catch (erro) {
    console.error(`Sincronização: não começou (${erro instanceof Error ? erro.message : "desconhecido"}).`);
    return NextResponse.json({ erro: "falha" }, { status: 500 });
  }
}
