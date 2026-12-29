// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ipDoVendedor } from "./ip-vendedor";

function cabecalhos(valores: Record<string, string>) {
  return {
    get(nome: string) {
      return valores[nome] ?? null;
    },
  };
}

describe("ipDoVendedor", () => {
  it("usa o IPv4 de x-real-ip", () => {
    expect(ipDoVendedor(cabecalhos({ "x-real-ip": "203.0.113.10" }))).toBe("203.0.113.10");
  });

  it("aceita IPv6", () => {
    expect(ipDoVendedor(cabecalhos({ "x-real-ip": "2001:db8::1" }))).toBe("2001:db8::1");
  });

  it("na falta de x-real-ip, pega o primeiro valor de x-forwarded-for", () => {
    expect(
      ipDoVendedor(cabecalhos({ "x-forwarded-for": "198.51.100.20, 10.0.0.1, 192.0.2.1" })),
    ).toBe("198.51.100.20");
  });

  it("prefere x-real-ip quando os dois cabeçalhos existem", () => {
    expect(
      ipDoVendedor(
        cabecalhos({
          "x-real-ip": "203.0.113.10",
          "x-forwarded-for": "198.51.100.20",
        }),
      ),
    ).toBe("203.0.113.10");
  });

  it("ignora valor inválido e segue sem encaminhamento", () => {
    expect(ipDoVendedor(cabecalhos({ "x-real-ip": "nao-e-ip" }))).toBeNull();
    expect(ipDoVendedor(cabecalhos({ "x-forwarded-for": "também-inválido, 10.0.0.1" }))).toBeNull();
  });

  it("devolve nulo quando os cabeçalhos faltam", () => {
    expect(ipDoVendedor(cabecalhos({}))).toBeNull();
  });
});
