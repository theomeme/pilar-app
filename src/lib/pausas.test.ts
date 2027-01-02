import { describe, expect, it, vi } from "vitest";
import { buscarPausasPendentes } from "./pausas";
import { destinoPausa } from "./destino-pausa";

describe("buscarPausasPendentes", () => {
  it("usa o contador de ações da consulta também quando o sino mostra uma automação", async () => {
    const data = { lista: [{ anuncio_id: "a1", estado: "andamento" }], total: 0, recentes: [] };
    const rpc = vi.fn(async () => ({ data, error: null }));
    expect(await buscarPausasPendentes({ rpc } as unknown as Parameters<typeof buscarPausasPendentes>[0])).toEqual(data);
    expect(rpc).toHaveBeenCalledWith("consultar_sino_pausas", { p_automatica: false });
  });

  it("devolve null quando a consulta falha", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { message: "falhou" } }));
    expect(await buscarPausasPendentes({ rpc } as unknown as Parameters<typeof buscarPausasPendentes>[0])).toBeNull();
  });
});

it("só aceita a ficha por UUID com o identificador da pendência", () => {
  const caminho = "/pecas/11111111-1111-1111-1111-111111111111?pausa=22222222-2222-2222-2222-222222222222";
  expect(destinoPausa(caminho)).toBe(caminho);
  for (const valor of [`//outro.tld${caminho}`, `${caminho}&next=//outro.tld`, `${caminho}#x`, caminho.replace("pecas", "api"), "/pecas/a?pausa=b"]) {
    expect(destinoPausa(valor)).toBeUndefined();
  }
});
