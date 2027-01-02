// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { processarAlertasPausa } from "./alertas-pausa";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/lib/supabase/sincronizacao", () => ({
  createClienteSincronizacao: () => ({ rpc }),
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  rpc.mockReset();
});

it("em timeout reapresenta a mesma chave e o mesmo conteúdo, e grava o aceite com a reserva nova", async () => {
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://pilar.test");
  vi.stubEnv("RESEND_API_KEY", "chave-teste");
  vi.stubEnv("ALERTAS_PAUSA_REMETENTE", "Pilar <alertas@pilar.test>");
  const mensagem = { from: "Pilar <alertas@pilar.test>", to: ["vendedor@example.test"],
    subject: "Confira um anúncio de peça sem estoque", text: "Ver pendência no Pilar", html: "<p>Pausa</p>" };
  const reservas = [[{ id: "entrega", reserva: "1" }], [], [{ id: "entrega", reserva: "2" }], []];
  rpc.mockImplementation(async (nome: string) => {
    if (nome === "reservar_alerta_pausa") return { data: reservas.shift(), error: null };
    if (nome === "preparar_alerta_pausa") return { data: { estado: "enviar", mensagem, tentativas: 1 }, error: null };
    return { data: null, error: null };
  });
  const fetch = vi.fn()
    .mockRejectedValueOnce(new DOMException("timeout", "TimeoutError"))
    .mockResolvedValueOnce(Response.json({ id: "id-resend" }));
  vi.stubGlobal("fetch", fetch);

  await processarAlertasPausa();
  await processarAlertasPausa();

  expect(fetch).toHaveBeenCalledTimes(2);
  for (const [url, opcoes] of fetch.mock.calls) {
    expect(url).toBe("https://api.resend.com/emails");
    expect(opcoes.headers["Idempotency-Key"]).toBe("alerta-pausa/entrega");
    expect(JSON.parse(opcoes.body)).toEqual(mensagem);
  }
  expect(rpc).toHaveBeenCalledWith("finalizar_alerta_pausa", expect.objectContaining({
    p_id: "entrega", p_reserva: "1", p_status: "pendente", p_falha: "resend_sem_resposta",
  }));
  expect(rpc).toHaveBeenCalledWith("finalizar_alerta_pausa", expect.objectContaining({
    p_id: "entrega", p_reserva: "2", p_status: "aceito", p_resend_id: "id-resend",
  }));
});
