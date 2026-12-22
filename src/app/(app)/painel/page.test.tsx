import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const createClient = vi.fn();

vi.mock("@/lib/supabase/server", () => ({ createClient: () => createClient() }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

function clienteComEstoque(pecas: number | null) {
  return {
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        maybeSingle: vi.fn(async () => ({
          data: pecas === null ? null : { pecas, valor_centavos: pecas * 3590 },
        })),
      })),
    })),
  };
}

describe("Painel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("mostra 0 peças em estoque quando o vendedor ainda não tem estoque", async () => {
    createClient.mockResolvedValue(clienteComEstoque(null));
    const { default: PainelPage } = await import("./page");

    render(await PainelPage());

    expect(screen.getByText("0 peças em estoque")).toBeInTheDocument();
  });

  it("mostra 1 peça em estoque no singular", async () => {
    createClient.mockResolvedValue(clienteComEstoque(1));
    const { default: PainelPage } = await import("./page");

    render(await PainelPage());

    expect(screen.getByText("1 peça em estoque")).toBeInTheDocument();
    expect(screen.queryByText("1 peças em estoque")).not.toBeInTheDocument();
  });

  it("mostra o plural com várias peças", async () => {
    createClient.mockResolvedValue(clienteComEstoque(2));
    const { default: PainelPage } = await import("./page");

    render(await PainelPage());

    expect(screen.getByText("2 peças em estoque")).toBeInTheDocument();
  });
});
