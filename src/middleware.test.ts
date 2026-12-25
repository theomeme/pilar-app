import { NextRequest, NextResponse } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { middleware } from "./middleware";

vi.mock("@/lib/supabase/middleware", () => ({ updateSession: async () => NextResponse.next() }));

function pedido(cookie: string, destino: "document" | "empty") {
  return new NextRequest("http://localhost:3000/painel", {
    headers: { cookie, "sec-fetch-dest": destino },
  });
}

describe("tema guardado", () => {
  it("vale por mais um ano a cada página aberta", async () => {
    const resposta = await middleware(pedido("pilar_tema=claro", "document"));

    expect(resposta.cookies.get("pilar_tema")).toMatchObject({ value: "claro", maxAge: 31_536_000 });
  });

  it("não é regravado no meio da navegação, para não desfazer uma troca recém-feita", async () => {
    const resposta = await middleware(pedido("pilar_tema=claro", "empty"));

    expect(resposta.cookies.get("pilar_tema")).toBeUndefined();
  });

  it("não é criado para quem ainda não escolheu", async () => {
    const resposta = await middleware(pedido("outro=1", "document"));

    expect(resposta.cookies.get("pilar_tema")).toBeUndefined();
  });
});
