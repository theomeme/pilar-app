import { afterEach, expect, it, vi } from "vitest";
import { sincronizacaoLiberada } from "./opcoes";

afterEach(() => vi.unstubAllEnvs());

it.each([["vendas", "SYNC_VENDAS"], ["pausa", "SYNC_PAUSA"]] as const)("%s só é liberada com %s=1", (opcao, variavel) => {
  for (const desligada of ["", "0", "false", "true"]) {
    vi.stubEnv(variavel, desligada);
    expect(sincronizacaoLiberada(opcao), desligada).toBe(false);
  }

  vi.stubEnv(variavel, "1");
  expect(sincronizacaoLiberada(opcao)).toBe(true);
});
