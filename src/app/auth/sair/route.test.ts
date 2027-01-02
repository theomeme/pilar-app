import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

const signOut = vi.fn(async () => ({ error: null }));
const cookieStore = { set: vi.fn(), get: vi.fn() };

vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { signOut } }) }));

describe("sair", () => {
  it("encerra a sessão e apaga o e-mail guardado no login", async () => {
    const { POST } = await import("./route");
    const resposta = await POST(
      new NextRequest("http://localhost:3000/auth/sair", { method: "POST" }),
    );

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(resposta.status).toBe(303);
    expect(resposta.headers.get("location")).toBe("http://localhost:3000/login");
    expect(cookieStore.set).toHaveBeenCalledWith(
      "pilar_email_login",
      "",
      expect.objectContaining({ maxAge: 0 }),
    );
  });
});
