// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { subirBanco } from "./banco";

const LINK = "https://www.enjoei.com.br/p/jaqueta";
const LINK_NOVO = "https://www.enjoei.com.br/p/jaqueta-nova";

let banco: Awaited<ReturnType<typeof subirBanco>>;
let ana: string;
let beto: string;

beforeAll(async () => {
  banco = await subirBanco({ permissaoAutomatica: false });
}, 60_000);
afterAll(() => banco.fechar());

beforeEach(async () => {
  await banco.conferir("delete from auth.users");
  ana = await banco.criarVendedor();
  beto = await banco.criarVendedor();
});

type Dados = { id?: string | null; versao?: string | null; titulo?: string; quantidade?: number; custo?: number; url?: string | null; preco?: number | null };

async function salvar(
  { id = null, versao = null, titulo = "Jaqueta", quantidade = 1, custo = 3590, url = null, preco = null }: Dados = {},
  vendedor: string | null = ana,
) {
  const [{ salva }] = await banco.como<{ salva: string }>(vendedor,
    "select salvar_peca($1, $2, $3, null, $4, $5, $6, $7) as salva", [id, versao, titulo, quantidade, custo, url, preco]);
  return salva;
}

/** O atualizado_em no formato em que a API do Supabase entrega a data para a ficha. */
const versaoDe = async (id: string) => (await banco.conferir<{ versao: string }>(
  "select to_json(atualizado_em) #>> '{}' as versao from produtos where id = $1", [id]))[0].versao;
const pecas = () => banco.conferir("select titulo, quantidade, custo_centavos from produtos");
const anuncios = () => banco.conferir("select canal, url, preco_centavos, status from anuncios order by canal");

describe("salvar_peca", () => {
  it("cadastra a peça com o link e o preço do Enjoei, que entra no valor do estoque", async () => {
    await salvar({ titulo: "  Jaqueta  ", quantidade: 2, url: LINK, preco: 8990 });

    expect(await pecas()).toEqual([{ titulo: "Jaqueta", quantidade: 2, custo_centavos: 3590 }]);
    expect(await anuncios()).toEqual([{ canal: "enjoei", url: LINK, preco_centavos: 8990, status: "ativo" }]);
    expect(await banco.como(ana, "select valor_centavos::int as valor, pecas_com_preco::int as com_preco from valor_estoque"))
      .toEqual([{ valor: 17980, com_preco: 1 }]);
  });

  it("sem link, cadastra a peça sem anúncio", async () => {
    await salvar();

    expect(await pecas()).toHaveLength(1);
    expect(await anuncios()).toEqual([]);
  });

  it("troca o link e o preço no mesmo anúncio, sem soltar a venda que já existe", async () => {
    const id = await salvar({ quantidade: 2, url: LINK, preco: 8990 });
    await banco.como(ana, "select registrar_venda_manual($1, 'enjoei', 8990)", [id]);

    await salvar({ id, versao: await versaoDe(id), url: LINK_NOVO, preco: 7990 });

    expect(await anuncios()).toEqual([{ canal: "enjoei", url: LINK_NOVO, preco_centavos: 7990, status: "ativo" }]);
    expect(await banco.conferir("select a.url from pedidos p join anuncios a on a.id = p.anuncio_id")).toEqual([{ url: LINK_NOVO }]);
  });

  it("limpar o link tira só o anúncio do Enjoei e preserva a venda", async () => {
    const id = await salvar({ quantidade: 2, url: LINK });
    await banco.como(ana, "insert into anuncios (user_id, produto_id, canal, id_externo) values ($1, $2, 'mercado_livre', 'MLB1')", [ana, id]);
    await banco.como(ana, "select registrar_venda_manual($1, 'enjoei', 8990)", [id]);

    await salvar({ id, versao: await versaoDe(id) });

    expect(await anuncios()).toMatchObject([{ canal: "mercado_livre" }]);
    expect(await banco.conferir("select bruto_centavos from pedidos")).toEqual([{ bruto_centavos: 8990 }]);
  });

  it("não salva por cima de uma venda feita depois que a ficha abriu", async () => {
    const id = await salvar({ url: LINK, preco: 8990 });
    const versao = await versaoDe(id);
    await banco.como(ana, "select registrar_venda_manual($1, 'enjoei', 8990)", [id]);

    await expect(salvar({ id, versao, titulo: "Jaqueta jeans", url: LINK_NOVO })).rejects.toThrow("peca_mudou");

    expect(await pecas()).toEqual([{ titulo: "Jaqueta", quantidade: 0, custo_centavos: 3590 }]);
    expect(await anuncios()).toMatchObject([{ url: LINK, preco_centavos: 8990 }]);
  });

  it("se o anúncio falha, a peça também não é salva nem alterada", async () => {
    const id = await salvar();
    const versao = await versaoDe(id);
    await banco.conferir("alter table anuncios add constraint falha_de_teste check (url <> 'https://falha.test')");

    try {
      await expect(salvar({ titulo: "Bolsa", url: "https://falha.test" })).rejects.toThrow("falha_de_teste");
      await expect(salvar({ id, versao, titulo: "Jaqueta jeans", url: "https://falha.test" })).rejects.toThrow("falha_de_teste");
    } finally {
      await banco.conferir("alter table anuncios drop constraint falha_de_teste");
    }

    expect(await pecas()).toEqual([{ titulo: "Jaqueta", quantidade: 1, custo_centavos: 3590 }]);
  });

  it.each<[string, Dados]>([
    ["sem título", { titulo: "  " }],
    ["com quantidade negativa", { quantidade: -1 }],
    ["com custo negativo", { custo: -1 }],
    ["com preço e sem link", { preco: 8990 }],
    ["com preço zero", { url: LINK, preco: 0 }],
  ])("recusa a peça %s", async (_, dados) => {
    await expect(salvar(dados)).rejects.toThrow("peca_invalida");
    expect(await pecas()).toEqual([]);
  });

  it("não altera a peça de outro vendedor e exige login", async () => {
    const id = await salvar({ url: LINK });
    const versao = await versaoDe(id);

    await expect(salvar({ id, versao, titulo: "Do Beto", url: LINK_NOVO }, beto)).rejects.toThrow("peca_mudou");
    await expect(salvar({}, null)).rejects.toThrow("permission denied");

    expect(await pecas()).toMatchObject([{ titulo: "Jaqueta" }]);
    expect(await anuncios()).toMatchObject([{ url: LINK }]);
  });
});

describe("duplicatas", () => {
  const conectar = (vendedor: string, conta: string) => banco.como(vendedor,
    "insert into contas_canal (user_id, canal, id_externo) values ($1, 'mercado_livre', $2) returning canal", [vendedor, conta]);
  const anunciar = (peca: string | null, canal = "enjoei") => banco.como(ana,
    "insert into anuncios (user_id, produto_id, canal, url) values ($1, $2, $3::canal, $4) returning canal", [ana, peca, canal, LINK]);

  it("cada vendedor tem uma conta do Mercado Livre só", async () => {
    await conectar(ana, "1");

    await expect(conectar(ana, "2")).rejects.toThrow("contas_canal_um_mercado_livre_idx");
    expect(await conectar(beto, "2")).toHaveLength(1);
  });

  it("cada peça tem um anúncio do Enjoei só, e o mesmo link pode estar em duas peças", async () => {
    const [peca, outra] = [await salvar({ url: LINK }), await salvar()];

    await expect(anunciar(peca)).rejects.toThrow("anuncios_um_enjoei_por_peca_idx");
    expect(await anunciar(outra)).toHaveLength(1);
    expect(await anunciar(peca, "mercado_livre")).toHaveLength(1);
  });

  it("anúncios de peças excluídas não contam como repetidos", async () => {
    const [peca, outra] = [await salvar({ url: LINK }), await salvar({ url: LINK })];

    await banco.como(ana, "delete from produtos where id in ($1, $2)", [peca, outra]);

    expect(await banco.conferir("select produto_id from anuncios")).toEqual([{ produto_id: null }, { produto_id: null }]);
  });
});

describe("foto do anúncio importado", () => {
  const FOTO = "https://http2.mlstatic.com/D_1-I.jpg";
  let conta: string;

  beforeEach(async () => {
    [{ id: conta }] = await banco.como<{ id: string }>(ana,
      "insert into contas_canal (user_id, canal, id_externo) values ($1, 'mercado_livre', '1') returning id", [ana]);
  });

  const importar = (...foto: [string | null] | []) => banco.como(ana,
    `select importar_anuncio_mercado_livre($1, 'MLB1', null, 'Jaqueta', 10000, 1, 'ativo'${foto.length ? ", $2" : ""})`, [conta, ...foto]);
  const foto = async () => (await banco.conferir<{ foto_url: string | null }>("select foto_url from anuncios"))[0].foto_url;

  it("entra na importação, muda quando o vendedor troca e continua se a resposta vier sem foto", async () => {
    await importar(FOTO);
    expect(await foto()).toBe(FOTO);

    await importar("https://http2.mlstatic.com/D_2-I.jpg");
    await importar(null);
    expect(await foto()).toBe("https://http2.mlstatic.com/D_2-I.jpg");
  });

  it("a versão do app que ainda não manda a foto continua importando", async () => {
    await importar();
    expect(await foto()).toBeNull();
  });
});
