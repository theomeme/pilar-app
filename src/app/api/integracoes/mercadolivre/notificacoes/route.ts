import { after } from "next/server";
import { codigoDoErro } from "@/lib/sincronizacao/erros";
import { processarPedido } from "@/lib/sincronizacao/vendas";

export const maxDuration = 60;

const TAMANHO_MAXIMO = 4096;

/** Null se não for um aviso de pedido do aplicativo do Pilar. */
async function lerAviso(request: Request): Promise<{ pedidoId: string; lojaId: string } | null> {
  const aplicativo = process.env.ML_CLIENT_ID;
  if (!aplicativo || Number(request.headers.get("content-length")) > TAMANHO_MAXIMO) return null;

  let aviso: Record<string, unknown>;
  try {
    const corpo = await request.text();
    if (corpo.length > TAMANHO_MAXIMO) return null;
    aviso = JSON.parse(corpo) ?? {};
  } catch {
    return null;
  }

  // Como números: o do aplicativo pode passar do inteiro exato do JavaScript, e aí o texto não bate.
  if (aviso.topic !== "orders_v2" || Number(aviso.application_id) !== Number(aplicativo)) return null;
  // De resource sai só o número. Ele nunca vira endereço, porque qualquer um pode mandar um aviso.
  const pedidoId = /^\/orders\/(\d{1,20})$/.exec(String(aviso.resource))?.[1];
  const lojaId = /^\d{1,20}$/.exec(String(aviso.user_id))?.[0];
  return pedidoId && lojaId ? { pedidoId, lojaId } : null;
}

/**
 * Avisos de pedido do Mercado Livre. Ele espera a resposta em 500 ms, então a consulta fica para
 * depois dela. O aviso não é assinado: só diz qual pedido buscar, e os dados vêm sempre da API.
 *
 * A resposta é 200 mesmo para o que não serve. Um aviso perdido volta na conferência periódica.
 */
export async function POST(request: Request) {
  const aviso = await lerAviso(request);
  if (aviso) {
    after(async () => {
      try {
        await processarPedido(aviso.pedidoId, { lojaId: aviso.lojaId });
      } catch (erro) {
        console.error(`Sincronização: aviso de pedido não processado (${codigoDoErro(erro)}).`);
      }
    });
  }
  return new Response(null, { status: 200 });
}
