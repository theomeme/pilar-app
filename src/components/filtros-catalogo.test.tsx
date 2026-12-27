import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { lerFiltros } from "@/lib/filtros-pecas";
import { FiltrosCatalogo, OrdenarPecas, TamanhoPagina } from "./filtros-catalogo";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

describe("seletores do catálogo", () => {
  it("não usam a aparência do sistema, em que o Safari ignora a altura", () => {
    const filtros = lerFiltros({});
    const { container } = render(
      <>
        <FiltrosCatalogo filtros={filtros} />
        <OrdenarPecas filtros={filtros} />
        <TamanhoPagina filtros={filtros} />
      </>,
    );
    const seletores = [...container.querySelectorAll("select")];

    expect(seletores).toHaveLength(6);
    for (const seletor of seletores) {
      expect(seletor).toHaveClass("appearance-none");
      expect(seletor.parentElement?.querySelector("svg")).toBeInTheDocument();
    }
  });
});
