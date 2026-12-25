import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { EscolherTema } from "./escolher-tema";

describe("EscolherTema", () => {
  afterEach(() => {
    delete document.documentElement.dataset.tema;
    document.cookie = "pilar_tema=; path=/; max-age=0";
  });

  it("começa com o tema atual selecionado", () => {
    render(<EscolherTema temaAtual="escuro" />);

    expect(screen.getByRole("group", { name: "Tema" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Escuro" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Sistema" })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "Claro" })).not.toBeChecked();
  });

  it("aplica e guarda o tema assim que o vendedor escolhe Claro", () => {
    render(<EscolherTema temaAtual="sistema" />);

    fireEvent.click(screen.getByRole("radio", { name: "Claro" }));

    expect(screen.getByRole("radio", { name: "Claro" })).toBeChecked();
    expect(document.documentElement).toHaveAttribute("data-tema", "claro");
    expect(document.cookie).toContain("pilar_tema=claro");
  });
});
