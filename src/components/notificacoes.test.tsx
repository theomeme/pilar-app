import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import type { AvisoDeVenda } from "@/lib/avisos-venda";
import type { PausaPendente } from "@/lib/pausas";
import { Notificacoes } from "./notificacoes";

const jaqueta: PausaPendente = {
  anuncioId: "a1",
  titulo: "Jaqueta jeans",
  canal: "mercado_livre",
  url: "https://produto.mercadolivre.com.br/MLB1",
};
const bolsa: PausaPendente = { anuncioId: "a2", titulo: "Bolsa", canal: "enjoei", url: null };

const cancelada: AvisoDeVenda = {
  eventoId: "e1",
  pecaId: "peca-1",
  titulo: "Camisa xadrez",
  vendidoEm: "2026-12-29T01:30:00Z",
  texto: "A venda foi cancelada. Se a peça voltou, acerte o estoque.",
};

const semAcao = async () => undefined;
const pendentes = <T,>(...lista: T[]) => ({ lista, total: lista.length });

function Sino(props: Partial<ComponentProps<typeof Notificacoes>>) {
  return <Notificacoes vendas={pendentes()} pausas={pendentes()} confirmarVenda={semAcao} confirmarPausa={semAcao} {...props} />;
}

describe("Notificacoes", () => {
  it("sem pendência mostra o texto padrão e nenhum contador", () => {
    render(<Sino />);

    expect(screen.getByLabelText("Notificações")).toHaveTextContent("");
    expect(screen.getByText("Nenhuma notificação nova.")).toBeInTheDocument();
  });

  it.each([
    ["das vendas", { vendas: null }],
    ["das pausas", { pausas: null }],
  ])("quando a busca %s falha não diz que está tudo certo", (_, falha) => {
    render(<Sino {...falha} />);

    expect(screen.queryByText("Nenhuma notificação nova.")).not.toBeInTheDocument();
    expect(screen.getByText(/Não foi possível carregar os avisos/)).toBeInTheDocument();
  });

  it("se só uma das buscas falha, mostra a outra e avisa que falta uma parte", () => {
    render(<Sino vendas={null} pausas={pendentes(jaqueta)} />);

    expect(screen.getByLabelText("Notificações: 1 anúncio para pausar")).toHaveTextContent("1");
    expect(screen.getByText("Jaqueta jeans")).toBeInTheDocument();
    expect(screen.getByText(/Não foi possível carregar todos os avisos/)).toBeInTheDocument();
  });

  it("mostra a peça, o canal e o link do anúncio, com o total no nome do sino", () => {
    render(<Sino pausas={pendentes(jaqueta)} />);

    expect(screen.getByLabelText("Notificações: 1 anúncio para pausar")).toHaveTextContent("1");
    expect(screen.getByText("Jaqueta jeans")).toBeInTheDocument();
    expect(screen.getByText("Mercado Livre")).toBeInTheDocument();
    expect(screen.getByText("Abrir anúncio").closest("a")).toHaveAttribute("href", jaqueta.url);
    expect(screen.queryByText("Nenhuma notificação nova.")).not.toBeInTheDocument();
  });

  it("não mostra link quando o anúncio não tem endereço", () => {
    render(<Sino pausas={pendentes(bolsa)} />);

    expect(screen.queryByText("Abrir anúncio")).not.toBeInTheDocument();
    expect(screen.getByText("Já pausei")).toBeInTheDocument();
  });

  it("Já pausei confirma só o anúncio escolhido e mostra o erro nele", async () => {
    const confirmarPausa = vi.fn(async () => ({ erro: "Não foi possível confirmar a pausa. Tente de novo." }));
    render(<Sino pausas={pendentes(jaqueta, bolsa)} confirmarPausa={confirmarPausa} />);
    expect(screen.getByLabelText("Notificações: 2 anúncios para pausar")).toBeInTheDocument();

    const item = screen.getByText("Bolsa").closest("li")!;
    fireEvent.click(within(item).getByText("Já pausei"));

    expect(await within(item).findByText(/Não foi possível confirmar/)).toBeInTheDocument();
    expect(confirmarPausa).toHaveBeenCalledExactlyOnceWith("a2");
  });

  it("com mais avisos do que cabem na lista, conta todos e diz quantos estão à mostra", () => {
    const { rerender } = render(<Sino pausas={{ lista: [jaqueta, bolsa], total: 45 }} />);

    expect(screen.getByLabelText("Notificações: 45 anúncios para pausar")).toHaveTextContent("45");
    expect(screen.getByText(/^Mostrando 2 de 45\./)).toBeInTheDocument();

    rerender(<Sino pausas={pendentes(jaqueta, bolsa)} />);
    expect(screen.queryByText(/^Mostrando/)).not.toBeInTheDocument();
  });

  it("a venda para conferir mostra a data, o que houve e o caminho para a peça", () => {
    render(<Sino vendas={pendentes(cancelada)} />);

    expect(screen.getByLabelText("Notificações: 1 venda para conferir")).toHaveTextContent("1");
    const avisos = within(screen.getByRole("region", { name: "Vendas para conferir" }));
    expect(avisos.getByText("Confira esta venda")).toBeInTheDocument();
    expect(avisos.getByText("Camisa xadrez")).toBeInTheDocument();
    // 1h30 em UTC ainda é o dia 28 em São Paulo.
    expect(avisos.getByText("Mercado Livre · 28/12/2026")).toBeInTheDocument();
    expect(avisos.getByText(cancelada.texto)).toBeInTheDocument();
    expect(avisos.getByText("Abrir peça").closest("a")).toHaveAttribute("href", "/pecas/peca-1");
    expect(avisos.getByText("Abrir peça").closest("a")).toHaveAccessibleDescription(/Camisa xadrez/);
  });

  it("sem a peça, que foi excluída, não mostra o link", () => {
    render(<Sino vendas={pendentes({ ...cancelada, pecaId: null })} />);

    expect(screen.queryByText("Abrir peça")).not.toBeInTheDocument();
    expect(screen.getByText("Entendi")).toBeInTheDocument();
  });

  it("conta vendas e pausas juntas, com as vendas primeiro", () => {
    render(<Sino vendas={{ lista: [cancelada], total: 2 }} pausas={pendentes(jaqueta)} />);

    expect(screen.getByLabelText("Notificações: 2 vendas para conferir e 1 anúncio para pausar")).toHaveTextContent("3");
    expect(screen.getAllByRole("region").map((grupo) => grupo.getAttribute("aria-label")))
      .toEqual(["Vendas para conferir", "Anúncios para pausar"]);
    expect(screen.getByText(/^Mostrando 1 de 2\./)).toBeInTheDocument();
  });

  it("Entendi confirma só o aviso escolhido e mostra o erro nele", async () => {
    const confirmarVenda = vi.fn(async () => ({ erro: "Não foi possível salvar. Tente de novo." }));
    const confirmarPausa = vi.fn(semAcao);
    render(
      <Sino
        vendas={pendentes(cancelada, { ...cancelada, eventoId: "e2", titulo: "Bolsa" })}
        confirmarVenda={confirmarVenda}
        confirmarPausa={confirmarPausa}
      />,
    );

    const item = screen.getByText("Bolsa").closest("li")!;
    fireEvent.click(within(item).getByText("Entendi"));

    expect(await within(item).findByText("Não foi possível salvar. Tente de novo.")).toBeInTheDocument();
    expect(confirmarVenda).toHaveBeenCalledExactlyOnceWith("e2");
    expect(confirmarPausa).not.toHaveBeenCalled();
  });
});
