import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SincronizacaoMercadoLivre } from "./sincronizacao-mercado-livre";

const DUAS = [
  { opcao: "vendas", ligada: false },
  { opcao: "pausa", ligada: true },
] as const;

const linha = (nome: string) => within(screen.getByRole("heading", { name: nome }).closest("li")!);
const clicar = (botao: HTMLElement) => act(async () => void fireEvent.click(botao));
const ponto = { desde: null, importadaEm: "2026-12-25T17:00:00Z" };
const tela = (props: Partial<Parameters<typeof SincronizacaoMercadoLivre>[0]> = {}) => (
  <SincronizacaoMercadoLivre
    opcoes={[...DUAS]}
    configurar={vi.fn()}
    ligarBaixa={vi.fn(async () => ({ ok: "Ligada." }))}
    ponto={ponto}
    temAnuncios={false}
    {...props}
  />
);

describe("SincronizacaoMercadoLivre", () => {
  it("cada botão muda só a própria opção", async () => {
    const configurar = vi.fn(async () => ({ ok: "Ligada." }));
    const ligarBaixa = vi.fn(async () => ({ ok: "Ligada." }));
    render(tela({ configurar, ligarBaixa }));

    await clicar(linha("Baixa automática").getByRole("button", { name: "Ligar" }));
    await clicar(linha("Pausa automática").getByRole("button", { name: "Desligar" }));

    expect(ligarBaixa).toHaveBeenCalledExactlyOnceWith(false);
    expect(configurar.mock.calls).toEqual([["pausa", false]]);
  });

  it("o leitor de tela diz de qual opção é cada botão", () => {
    render(tela());

    expect(screen.getByRole("button", { name: "Ligar" })).toHaveAccessibleDescription("Baixa automática");
    expect(screen.getByRole("button", { name: "Desligar" })).toHaveAccessibleDescription("Pausa automática");
  });

  it("se não salvou, avisa na opção certa e ela continua como estava", async () => {
    const configurar = vi.fn(async () => ({ erro: "Não foi possível salvar. Tente de novo." }));
    render(tela({ ligarBaixa: configurar }));

    await clicar(linha("Baixa automática").getByRole("button", { name: "Ligar" }));

    expect(linha("Baixa automática").getByRole("alert")).toHaveTextContent("Não foi possível salvar. Tente de novo.");
    expect(linha("Baixa automática").getByRole("status")).toHaveTextContent("Desligada");
    expect(linha("Pausa automática").queryByRole("alert")).not.toBeInTheDocument();
  });

  it("enquanto salva, não aceita outro clique", async () => {
    let terminar = () => {};
    const configurar = vi.fn(() => new Promise<undefined>((resolver) => (terminar = () => resolver(undefined))));
    render(tela({ ligarBaixa: configurar }));

    await clicar(screen.getByRole("button", { name: "Ligar" }));
    expect(screen.getByRole("button", { name: "Salvando..." })).toBeDisabled();

    await act(async () => terminar());
    expect(screen.getByRole("button", { name: "Ligar" })).toBeEnabled();
  });

  it("mostra o resultado de Sincronizar agora", async () => {
    const testes = {
      sincronizarAgora: vi.fn(async () => ({ ok: "Sincronização concluída." })),
      simularVenda: vi.fn(async () => ({ erro: "Nada mudou." })),
    };
    render(tela({ testes: { ...testes, simularVendaAnterior: vi.fn() } }));

    await clicar(screen.getByRole("button", { name: "Sincronizar agora" }));
    await clicar(screen.getByRole("button", { name: "Simular venda no Mercado Livre" }));

    expect(screen.getByText("Sincronização concluída.")).toHaveAttribute("role", "status");
    expect(screen.getByText("Nada mudou.")).toHaveAttribute("role", "alert");
    expect(testes.simularVenda).toHaveBeenCalledOnce();
  });

  it("não simula venda se a baixa automática não está liberada", () => {
    const testes = { sincronizarAgora: vi.fn(), simularVenda: vi.fn() };
    render(tela({ opcoes: [DUAS[1]], testes: { ...testes, simularVendaAnterior: vi.fn() } }));

    expect(screen.queryByRole("button", { name: "Simular venda no Mercado Livre" })).not.toBeInTheDocument();
  });

  describe("conferência das vendas", () => {
    const mostrar = (ligada: boolean, situacao: { vendasConferidasEm?: string; ultimoErro?: string } = {}) =>
      render(tela({ opcoes: [{ opcao: "vendas", ligada }], ...situacao }));

    it("antes de ligar, não mostra o aviso antigo nem a conferência", () => {
      mostrar(false, { vendasConferidasEm: "29/12/2026, 12:20", ultimoErro: "temporario" });

      expect(screen.queryByText(/as vendas feitas depois da importação também contam/)).not.toBeInTheDocument();
      expect(screen.queryByText(/conferidas até/)).not.toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("depois de ligar, diz até quando as vendas foram conferidas", () => {
      const { unmount } = mostrar(true);
      expect(screen.getByText("A primeira conferência leva alguns minutos.")).toBeInTheDocument();
      unmount();

      mostrar(true, { vendasConferidasEm: "29/12/2026, 12:20" });
      expect(screen.getByText("Vendas conferidas até 29/12/2026, 12:20.")).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it.each([
      ["sem_permissao", "O Pilar não conseguiu acessar suas vendas. Reconecte a conta do Mercado Livre."],
      ["reconectar", "O Pilar não conseguiu acessar suas vendas. Reconecte a conta do Mercado Livre."],
      ["temporario", "A última conferência falhou. O Pilar tenta de novo em alguns minutos."],
      ["banco_57014", "A última conferência falhou. O Pilar tenta de novo em alguns minutos."],
    ])("com o erro %s, diz o que acontece, sem esconder a última conferência", (ultimoErro, texto) => {
      const { unmount } = mostrar(true, { ultimoErro, vendasConferidasEm: "29/12/2026, 12:20" });
      expect(screen.getByRole("alert")).toHaveTextContent(texto);
      expect(screen.getByText("Vendas conferidas até 29/12/2026, 12:20.")).toBeInTheDocument();
      unmount();

      mostrar(true, { ultimoErro });
      expect(screen.queryByText(/primeira conferência/)).not.toBeInTheDocument();
    });
  });
});
