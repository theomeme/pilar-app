import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MiniaturaPeca } from "./lista-pecas";

describe("MiniaturaPeca", () => {
  it("põe a foto por cima do ícone, que aparece se ela não carregar", () => {
    const { container } = render(<MiniaturaPeca foto="https://http2.mlstatic.com/D_1-I.jpg" />);

    expect(container.querySelector("img")).toHaveAttribute("src", "https://http2.mlstatic.com/D_1-I.jpg");
    expect(container.querySelector("img")).toHaveAttribute("alt", "");
    expect(container.querySelector("svg")).toBeInTheDocument();
  });

  it("sem foto mostra só o ícone", () => {
    const { container } = render(<MiniaturaPeca foto={null} />);

    expect(container.querySelector("img")).not.toBeInTheDocument();
    expect(container.querySelector("svg")).toBeInTheDocument();
  });
});
