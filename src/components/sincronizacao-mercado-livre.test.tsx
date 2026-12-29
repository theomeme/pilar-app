import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SincronizacaoMercadoLivre } from "./sincronizacao-mercado-livre";

const DUAS = [
  { opcao: "vendas", ligada: false },
  { opcao: "pausa", ligada: true },
] as const;

const linha = (nome: string) => within(screen.getByRole("heading", { name: nome }).closest("li")!);
const clicar = (botao: HTMLElement) => act(async () => void fireEvent.click(botao));

describe("SincronizacaoMercadoLivre", () => {
  it("cada botão muda só a própria opção", async () => {
    const configurar = vi.fn(async () => ({ ok: "Ligada." }));
    render(<SincronizacaoMercadoLivre opcoes={[...DUAS]} configurar={configurar} />);

    await clicar(linha("Baixa automática").getByRole("button", { name: "Ligar" }));
    await clicar(linha("Pausa automática").getByRole("button", { name: "Desligar" }));

    expect(configurar.mock.calls).toEqual([["vendas", true], ["pausa", false]]);
  });

  it("o leitor de tela diz de qual opção é cada botão", () => {
    render(<SincronizacaoMercadoLivre opcoes={[...DUAS]} configurar={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Ligar" })).toHaveAccessibleDescription("Baixa automática");
    expect(screen.getByRole("button", { name: "Desligar" })).toHaveAccessibleDescription("Pausa automática");
  });

  it("se não salvou, avisa na opção certa e ela continua como estava", async () => {
    const configurar = vi.fn(async () => ({ erro: "Não foi possível salvar. Tente de novo." }));
    render(<SincronizacaoMercadoLivre opcoes={[...DUAS]} configurar={configurar} />);

    await clicar(linha("Baixa automática").getByRole("button", { name: "Ligar" }));

    expect(linha("Baixa automática").getByRole("alert")).toHaveTextContent("Não foi possível salvar. Tente de novo.");
    expect(linha("Baixa automática").getByRole("status")).toHaveTextContent("Desligada");
    expect(linha("Pausa automática").queryByRole("alert")).not.toBeInTheDocument();
  });

  it("enquanto salva, não aceita outro clique", async () => {
    let terminar = () => {};
    const configurar = vi.fn(() => new Promise<undefined>((resolver) => (terminar = () => resolver(undefined))));
    render(<SincronizacaoMercadoLivre opcoes={[...DUAS]} configurar={configurar} />);

    await clicar(screen.getByRole("button", { name: "Ligar" }));
    expect(screen.getByRole("button", { name: "Salvando..." })).toBeDisabled();

    await act(async () => terminar());
    expect(screen.getByRole("button", { name: "Ligar" })).toBeEnabled();
  });

  it("mostra o resultado de Sincronizar agora", async () => {
    const sincronizar = vi.fn(async () => ({ ok: "Sincronização concluída." }));
    render(<SincronizacaoMercadoLivre opcoes={[...DUAS]} configurar={vi.fn()} sincronizar={sincronizar} />);

    await clicar(screen.getByRole("button", { name: "Sincronizar agora" }));

    expect(screen.getByText("Sincronização concluída.")).toHaveAttribute("role", "status");
  });
});
