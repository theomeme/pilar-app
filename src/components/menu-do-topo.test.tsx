import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MenuDoTopo } from "./menu-do-topo";

const rota = vi.hoisted(() => ({ caminho: "/painel" }));
vi.mock("next/navigation", () => ({ usePathname: () => rota.caminho }));

const tela = () => (
  <MenuDoTopo>
    <summary>Minha conta</summary>
    <input aria-label="Nome da loja" />
  </MenuDoTopo>
);

describe("MenuDoTopo", () => {
  it("fecha quando o vendedor troca de tela, sem perder o que ele digitou", () => {
    const { container, rerender } = render(tela());
    const menu = container.querySelector("details")!;
    menu.open = true;
    fireEvent.change(screen.getByLabelText("Nome da loja"), { target: { value: "Brechó Aurora" } });

    rerender(tela());
    expect(menu.open).toBe(true);

    rota.caminho = "/pecas";
    rerender(tela());
    expect(menu.open).toBe(false);
    expect(screen.getByLabelText("Nome da loja")).toHaveValue("Brechó Aurora");
  });

  it("não fecha o menu que já estava aberto quando a página terminou de carregar", () => {
    const { container } = render(<MenuDoTopo open><summary>Minha conta</summary></MenuDoTopo>);

    expect(container.querySelector("details")!.open).toBe(true);
  });
});
