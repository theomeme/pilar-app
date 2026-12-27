import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { PausaPendente } from "@/lib/pausas";
import { Notificacoes } from "./notificacoes";

const jaqueta: PausaPendente = {
  anuncioId: "a1",
  titulo: "Jaqueta jeans",
  canal: "mercado_livre",
  url: "https://produto.mercadolivre.com.br/MLB1",
};
const bolsa: PausaPendente = { anuncioId: "a2", titulo: "Bolsa", canal: "enjoei", url: null };

const semAcao = async () => undefined;
const pendentes = (...lista: PausaPendente[]) => ({ lista, total: lista.length });

describe("Notificacoes", () => {
  it("sem pendência mostra o texto padrão e nenhum contador", () => {
    render(<Notificacoes pausas={pendentes()} confirmarPausa={semAcao} />);

    expect(screen.getByLabelText("Notificações")).toHaveTextContent("");
    expect(screen.getByText("Nenhuma notificação nova.")).toBeInTheDocument();
  });

  it("quando a busca falha não diz que está tudo certo", () => {
    render(<Notificacoes pausas={null} confirmarPausa={semAcao} />);

    expect(screen.queryByText("Nenhuma notificação nova.")).not.toBeInTheDocument();
    expect(screen.getByText(/Não foi possível carregar os avisos/)).toBeInTheDocument();
  });

  it("mostra a peça, o canal e o link do anúncio, com o total no nome do sino", () => {
    render(<Notificacoes pausas={pendentes(jaqueta)} confirmarPausa={semAcao} />);

    expect(screen.getByLabelText("Notificações: 1 anúncio para pausar")).toHaveTextContent("1");
    expect(screen.getByText("Jaqueta jeans")).toBeInTheDocument();
    expect(screen.getByText("Mercado Livre")).toBeInTheDocument();
    expect(screen.getByText("Abrir anúncio").closest("a")).toHaveAttribute("href", jaqueta.url);
    expect(screen.queryByText("Nenhuma notificação nova.")).not.toBeInTheDocument();
  });

  it("não mostra link quando o anúncio não tem endereço", () => {
    render(<Notificacoes pausas={pendentes(bolsa)} confirmarPausa={semAcao} />);

    expect(screen.queryByText("Abrir anúncio")).not.toBeInTheDocument();
    expect(screen.getByText("Já pausei")).toBeInTheDocument();
  });

  it("Já pausei confirma só o anúncio escolhido e mostra o erro nele", async () => {
    const confirmarPausa = vi.fn(async () => ({ erro: "Não foi possível confirmar a pausa. Tente de novo." }));
    render(<Notificacoes pausas={pendentes(jaqueta, bolsa)} confirmarPausa={confirmarPausa} />);
    expect(screen.getByLabelText("Notificações: 2 anúncios para pausar")).toBeInTheDocument();

    const item = screen.getByText("Bolsa").closest("li")!;
    fireEvent.click(within(item).getByText("Já pausei"));

    expect(await within(item).findByText(/Não foi possível confirmar/)).toBeInTheDocument();
    expect(confirmarPausa).toHaveBeenCalledExactlyOnceWith("a2");
  });

  it("com mais avisos do que cabem na lista, conta todos e diz quantos estão à mostra", () => {
    const { rerender } = render(<Notificacoes pausas={{ lista: [jaqueta, bolsa], total: 45 }} confirmarPausa={semAcao} />);

    expect(screen.getByLabelText("Notificações: 45 anúncios para pausar")).toHaveTextContent("45");
    expect(screen.getByText(/^Mostrando 2 de 45\./)).toBeInTheDocument();

    rerender(<Notificacoes pausas={pendentes(jaqueta, bolsa)} confirmarPausa={semAcao} />);
    expect(screen.queryByText(/^Mostrando/)).not.toBeInTheDocument();
  });
});
