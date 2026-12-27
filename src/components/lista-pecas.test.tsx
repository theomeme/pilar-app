import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Canal } from "@/lib/anuncio";
import { ListaPecas, MiniaturaPeca } from "./lista-pecas";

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

describe("ListaPecas", () => {
  it("mostra os canais sempre na mesma ordem, venha como vier do banco", () => {
    const anuncio = (canal: Canal) => ({ canal, status: "ativo", preco_centavos: 1000, foto_url: null, atualizado_em: "2026-12-27T00:00:00Z" });
    const { container } = render(
      <ListaPecas pecas={[{ id: "p1", titulo: "Saia", sku: null, quantidade: 1, custo_centavos: 0, anuncios: [anuncio("enjoei"), anuncio("mercado_livre")] }]} />,
    );
    const icones = [...container.querySelectorAll("tbody img")].map((img) => img.getAttribute("src"));

    expect(icones).toEqual(["/figma/mercado-livre.svg", "/figma/enjoei.svg"]);
  });
});
