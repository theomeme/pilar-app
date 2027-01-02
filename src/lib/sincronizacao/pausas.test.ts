// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import type { ClienteSincronizacao } from "@/lib/supabase/sincronizacao";
import { processarPausas } from "./pausas";

const { obterTokenValido } = vi.hoisted(() => ({ obterTokenValido: vi.fn() }));
vi.mock("@/lib/mercado-livre/conta", () => ({ obterTokenValido }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const conta = { user_id: "vendedor", conta_id: "conta", vendas_conferidas_em: null, vendas_desde: null, ultimo_erro: null, atualizada_em: "" };
const anuncio = { id: "MLB123", seller_id: 55, status: "active" };

async function processar(resposta: Response) {
  vi.stubEnv("ML_MOCK", "");
  obterTokenValido.mockResolvedValue({ ok: true, contaId: "conta", idExterno: "55", accessToken: "teste" });
  const trabalho = [{ evento_id: "ocorrencia", reserva: "reserva", item: anuncio.id, loja: "55", tentativas: 1 }];
  const rpc = vi.fn()
    .mockResolvedValueOnce({ data: trabalho })
    .mockResolvedValueOnce({ data: true })
    .mockResolvedValueOnce({ error: null })
    .mockResolvedValueOnce({ data: [] });
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json(anuncio))
    .mockResolvedValueOnce(resposta);
  vi.stubGlobal("fetch", fetch);
  await processarPausas({ rpc } as unknown as ClienteSincronizacao, conta, Date.now() + 40_000);
  expect(fetch.mock.calls.map(([, opcoes]) => opcoes.method)).toEqual(["GET", "PUT"]);
  expect(fetch.mock.calls[1][1].body).toBe('{"status":"paused"}');
  expect(rpc.mock.calls.map(([nome]) => nome)).toEqual([
    "reservar_pausa", "pausa_ainda_elegivel", "concluir_tentativa_pausa", "reservar_pausa",
  ]);
  return rpc.mock.calls[2][1];
}

it("só guarda pausa pelo Pilar com confirmação para a loja do anúncio", async () => {
  expect(await processar(Response.json({ ...anuncio, status: "paused" })))
    .toMatchObject({ p_resultado: "pausado", p_status_canal: "pausado", p_erro: null });
});

it("uma recusa de permissão conserva a observação ativa e pede reconexão", async () => {
  expect(await processar(new Response(null, { status: 403 })))
    .toMatchObject({ p_resultado: null, p_status_canal: "ativo", p_erro: "reconectar" });
});
