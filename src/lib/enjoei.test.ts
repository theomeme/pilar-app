import { describe, expect, it } from "vitest";
import { hostEnjoeiPermitido, lerAnuncioEnjoei, lerLinkEnjoei } from "./enjoei";

function form(url: string) {
  const data = new FormData();
  data.set("enjoei", url);
  return data;
}

describe("hostEnjoeiPermitido", () => {
  it("aceita o domínio e subdomínios reais, sem diferenciar maiúsculas", () => {
    expect(hostEnjoeiPermitido("enjoei.com.br")).toBe(true);
    expect(hostEnjoeiPermitido("www.enjoei.com.br")).toBe(true);
    expect(hostEnjoeiPermitido("WWW.ENJOEI.COM.BR")).toBe(true);
    expect(hostEnjoeiPermitido("loja.enjoei.com.br")).toBe(true);
  });

  it("recusa domínios que só terminam com o texto enjoei.com.br", () => {
    expect(hostEnjoeiPermitido("malicioso-enjoei.com.br")).toBe(false);
    expect(hostEnjoeiPermitido("notenjoei.com.br")).toBe(false);
    expect(hostEnjoeiPermitido("enjoei.com.br.evil.com")).toBe(false);
    expect(hostEnjoeiPermitido("enjoei.com")).toBe(false);
  });
});

describe("lerLinkEnjoei", () => {
  it("devolve null quando o campo está vazio", () => {
    expect(lerLinkEnjoei(form(""))).toBeNull();
    expect(lerLinkEnjoei(new FormData())).toBeNull();
  });

  it("aceita HTTPS no Enjoei e em subdomínio", () => {
    expect(lerLinkEnjoei(form("https://enjoei.com.br/p/peca"))).toBe("https://enjoei.com.br/p/peca");
    expect(lerLinkEnjoei(form("https://www.enjoei.com.br/p/peca"))).toBe(
      "https://www.enjoei.com.br/p/peca",
    );
    expect(lerLinkEnjoei(form("https://WWW.Enjoei.COM.BR/p/peca"))).toMatch(
      /^https:\/\/www\.enjoei\.com\.br\/p\/peca/,
    );
  });

  it("recusa HTTP mesmo no domínio certo", () => {
    expect(lerLinkEnjoei(form("http://www.enjoei.com.br/p/peca"))).toEqual({
      erro: "O link precisa ser HTTPS de enjoei.com.br.",
    });
  });

  it("recusa domínio falso, sufixo colado e host parecido", () => {
    for (const url of [
      "https://malicioso-enjoei.com.br/p/peca",
      "https://notenjoei.com.br/p/peca",
      "https://enjoei.com.br.evil.com/p/peca",
      "https://enjoei.com/p/peca",
    ]) {
      expect(lerLinkEnjoei(form(url))).toEqual({
        erro: "O link precisa ser HTTPS de enjoei.com.br.",
      });
    }
  });

  it("recusa URL inválida", () => {
    expect(lerLinkEnjoei(form("não é um link"))).toEqual({ erro: "Link do Enjoei inválido." });
  });
});

describe("lerAnuncioEnjoei", () => {
  const LINK = "https://www.enjoei.com.br/p/peca";
  function ler(url: string, preco: string) {
    const data = form(url);
    data.set("preco_enjoei", preco);
    return lerAnuncioEnjoei(data);
  }

  it("lê o link e o preço, e os dois são opcionais", () => {
    expect(ler(LINK, "R$ 89,90")).toEqual({ url: LINK, precoCentavos: 8990 });
    expect(ler(LINK, " ")).toEqual({ url: LINK, precoCentavos: null });
    expect(ler("", "")).toEqual({ url: null, precoCentavos: null });
  });

  it.each(["caro", "0", "0,00", "-10"])("recusa o preço %o", (preco) => {
    expect(ler(LINK, preco)).toEqual({ erro: "Preço inválido. Use por exemplo 89,90." });
  });

  it("pede o link quando só o preço foi preenchido", () => {
    expect(ler("", "89,90")).toEqual({ erro: "Cole o link do anúncio do Enjoei para salvar o preço." });
  });
});
