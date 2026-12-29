import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cifrar, decifrar } from "./cripto";
import { gravarContaMercadoLivre, obterTokenValido } from "./conta";

type Linha = Record<string, unknown>;

function clienteMemoria(inicial: Linha | null) {
  let linha = inicial ? { ...inicial } : null;
  const updates: Linha[] = [];

  const builder: Record<string, unknown> = {};
  const encadear = () => builder;
  builder.select = vi.fn(encadear);
  builder.eq = vi.fn(encadear);
  const maybeSingle = vi.fn(async () => ({ data: linha }));
  builder.maybeSingle = maybeSingle;
  builder.insert = vi.fn(async (dados: Linha) => {
    linha = { id: "conta-1", ...dados };
    return { error: null };
  });
  builder.update = vi.fn((dados: Linha) => {
    updates.push(dados);
    linha = { ...(linha ?? {}), ...dados };
    return builder;
  });
  builder.then = (resolve: (valor: { error: null }) => unknown) =>
    Promise.resolve({ error: null }).then(resolve);

  /** Como `reservar_renovacao_token`: só um por vez, e a reserva vence em 30 segundos. */
  const reservar = vi.fn(async () => {
    const livre = !linha?.renovando_ate || Number(linha.renovando_ate) < Date.now();
    if (livre) linha = { ...linha, renovando_ate: Date.now() + 30_000 };
    return { data: livre, error: null };
  });

  return {
    updates,
    reservar,
    /** O que outro servidor grava na conta enquanto este roda. */
    gravarPorFora(dados: Linha) {
      linha = { ...linha, ...dados };
    },
    /** A próxima leitura da conta volta com `error`, como o cliente do Supabase faz. */
    falharProximaLeitura() {
      const error = { code: "57014", message: "canceling statement due to statement timeout" };
      maybeSingle.mockResolvedValueOnce({ data: null, error } as never);
    },
    get linha() {
      return linha;
    },
    client: {
      from: vi.fn(() => builder),
      rpc: reservar,
    },
  };
}

describe("conta do Mercado Livre", () => {
  beforeEach(() => {
    process.env.ML_TOKEN_KEY = randomBytes(32).toString("base64");
    vi.stubEnv("ML_MOCK", "");
    vi.stubEnv("ML_CLIENT_ID", "cliente-teste");
    vi.stubEnv("ML_CLIENT_SECRET", "segredo-teste");
    vi.stubEnv(
      "ML_REDIRECT_URI",
      "https://pilar-app.vercel.app/api/integracoes/mercadolivre/callback",
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    delete process.env.ML_TOKEN_KEY;
  });

  it("grava access e refresh cifrados, nunca em texto puro", async () => {
    const memoria = clienteMemoria(null);

    await gravarContaMercadoLivre(
      memoria.client as never,
      "user-1",
      {
        access_token: "acesso-aberto",
        refresh_token: "refresh-aberto",
        expires_in: 21600,
        scope: "read",
        user_id: 99,
      },
      "APELIDO",
    );

    const gravado = memoria.linha!;
    expect(gravado.access_token_cifrado).not.toBe("acesso-aberto");
    expect(gravado.refresh_token_cifrado).not.toBe("refresh-aberto");
    expect(decifrar(String(gravado.access_token_cifrado))).toBe("acesso-aberto");
    expect(decifrar(String(gravado.refresh_token_cifrado))).toBe("refresh-aberto");
    expect(JSON.stringify(gravado)).not.toContain("acesso-aberto");
    expect(JSON.stringify(gravado)).not.toContain("refresh-aberto");
  });

  it("na renovação grava o refresh token novo junto com o access token", async () => {
    const memoria = clienteMemoria({
      id: "conta-1",
      user_id: "user-1",
      apelido: "APELIDO",
      id_externo: "99",
      access_token_cifrado: cifrar("acesso-velho"),
      refresh_token_cifrado: cifrar("refresh-velho"),
      token_expira_em: new Date(Date.now() + 60_000).toISOString(),
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          access_token: "acesso-novo",
          refresh_token: "refresh-novo",
          expires_in: 21600,
          scope: "read",
          user_id: 99,
        }),
      ),
    );

    const resultado = await obterTokenValido(memoria.client as never, "user-1");

    expect(resultado).toEqual({
      ok: true,
      accessToken: "acesso-novo",
      contaId: "conta-1",
      idExterno: "99",
    });
    const update = memoria.updates[0];
    expect(decifrar(String(update.access_token_cifrado))).toBe("acesso-novo");
    expect(decifrar(String(update.refresh_token_cifrado))).toBe("refresh-novo");
    expect(JSON.stringify(update)).not.toContain("acesso-novo");
    expect(JSON.stringify(update)).not.toContain("refresh-novo");
  });

  it("não renova se o token ainda vale mais de 5 minutos", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const memoria = clienteMemoria({
      id: "conta-1",
      user_id: "user-1",
      apelido: "APELIDO",
      id_externo: "99",
      access_token_cifrado: cifrar("acesso-atual"),
      refresh_token_cifrado: cifrar("refresh-atual"),
      token_expira_em: new Date(Date.now() + 30 * 60_000).toISOString(),
    });

    await expect(obterTokenValido(memoria.client as never, "user-1")).resolves.toEqual({
      ok: true,
      accessToken: "acesso-atual",
      contaId: "conta-1",
      idExterno: "99",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("não dispara duas renovações em paralelo para a mesma conta", async () => {
    let chamadas = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        chamadas += 1;
        await new Promise((r) => setTimeout(r, 30));
        return Response.json({
          access_token: "acesso-novo",
          refresh_token: "refresh-novo",
          expires_in: 21600,
          user_id: 99,
        });
      }),
    );
    const memoria = clienteMemoria({
      id: "conta-1",
      user_id: "user-1",
      apelido: "APELIDO",
      id_externo: "99",
      access_token_cifrado: cifrar("acesso-velho"),
      refresh_token_cifrado: cifrar("refresh-velho"),
      token_expira_em: new Date(Date.now() + 10_000).toISOString(),
    });

    const [a, b] = await Promise.all([
      obterTokenValido(memoria.client as never, "user-1"),
      obterTokenValido(memoria.client as never, "user-1"),
    ]);

    expect(chamadas).toBe(1);
    expect(a).toEqual(b);
  });

  describe("quando a rotina do servidor e o vendedor precisam do token juntos", () => {
    const vencida = () => ({
      id: "conta-1",
      user_id: "user-1",
      id_externo: "99",
      access_token_cifrado: cifrar("acesso-velho"),
      refresh_token_cifrado: cifrar("refresh-velho"),
      token_expira_em: new Date(Date.now() - 1000).toISOString(),
    });
    const renovada = () => ({
      access_token_cifrado: cifrar("acesso-do-outro"),
      refresh_token_cifrado: cifrar("refresh-do-outro"),
      token_expira_em: new Date(Date.now() + 6 * 60 * 60_000).toISOString(),
      renovando_ate: null,
    });
    const respostaNova = () =>
      Response.json({ access_token: "acesso-novo", refresh_token: "refresh-novo", expires_in: 21600, user_id: 99 });

    afterEach(() => vi.useRealTimers());

    it("espera quem já está renovando e usa o token que ele gravar", async () => {
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);
      const memoria = clienteMemoria({ ...vencida(), renovando_ate: Date.now() + 30_000 });

      const espera = obterTokenValido(memoria.client as never, "user-1");
      setTimeout(() => memoria.gravarPorFora(renovada()), 50);

      await expect(espera).resolves.toMatchObject({ ok: true, accessToken: "acesso-do-outro" });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("se o outro não termina em 5 segundos, desiste sem gastar o refresh token", async () => {
      vi.useFakeTimers();
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);
      const memoria = clienteMemoria({ ...vencida(), renovando_ate: Date.now() + 30_000 });

      const desistiu = expect(obterTokenValido(memoria.client as never, "user-1")).rejects.toMatchObject({ codigo: "falha" });
      await vi.advanceTimersByTimeAsync(5_500);

      await desistiu;
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("não reusa o refresh token que o outro gastou entre a leitura e a reserva", async () => {
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);
      const memoria = clienteMemoria(vencida());
      memoria.reservar.mockImplementationOnce(async () => {
        memoria.gravarPorFora(renovada());
        return { data: true, error: null };
      });

      await expect(obterTokenValido(memoria.client as never, "user-1")).resolves.toMatchObject({
        ok: true,
        accessToken: "acesso-do-outro",
      });
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("se a renovação falha, quem tentar em seguida não espera a reserva vencer", async () => {
      const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError("fetch failed")).mockResolvedValueOnce(respostaNova());
      vi.stubGlobal("fetch", fetchMock);
      const memoria = clienteMemoria(vencida());

      await expect(obterTokenValido(memoria.client as never, "user-1")).rejects.toThrow("fetch failed");
      expect(memoria.linha).toMatchObject({ renovando_ate: null });
      await expect(obterTokenValido(memoria.client as never, "user-1")).resolves.toMatchObject({ accessToken: "acesso-novo" });
    });

    it("se a reserva falha no banco, não arrisca renovar sem ela", async () => {
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);
      const memoria = clienteMemoria(vencida());
      memoria.reservar.mockResolvedValueOnce({ data: null, error: { code: "57014" } } as never);

      await expect(obterTokenValido(memoria.client as never, "user-1")).rejects.toMatchObject({ codigo: "falha" });
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  it("com invalid_grant não apaga a conta e pede para conectar de novo", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ error: "invalid_grant" }, { status: 400 })),
    );
    const memoria = clienteMemoria({
      id: "conta-1",
      user_id: "user-1",
      apelido: "APELIDO",
      id_externo: "99",
      access_token_cifrado: cifrar("acesso-velho"),
      refresh_token_cifrado: cifrar("refresh-velho"),
      token_expira_em: new Date(Date.now() - 1000).toISOString(),
    });

    await expect(obterTokenValido(memoria.client as never, "user-1")).resolves.toEqual({
      ok: false,
      motivo: "reconectar",
    });
    expect(memoria.linha).not.toBeNull();
    expect(memoria.client.from).not.toHaveBeenCalledWith("delete");
  });

  it("falha de descriptografia pede reconexão e não devolve o token", async () => {
    const memoria = clienteMemoria({
      id: "conta-1",
      user_id: "user-1",
      apelido: "APELIDO",
      id_externo: "99",
      access_token_cifrado: "isto-nao-e-um-token-cifrado",
      refresh_token_cifrado: "tambem-invalido",
      token_expira_em: new Date(Date.now() + 30 * 60_000).toISOString(),
    });

    const resultado = await obterTokenValido(memoria.client as never, "user-1");
    expect(resultado).toEqual({ ok: false, motivo: "reconectar" });
    expect(JSON.stringify(resultado)).not.toContain("isto-nao-e-um-token-cifrado");
  });

  describe("quando a leitura da conta falha", () => {
    const conta = () => ({
      id: "conta-1",
      user_id: "user-1",
      apelido: "APELIDO",
      id_externo: "99",
      access_token_cifrado: cifrar("acesso-atual"),
      refresh_token_cifrado: cifrar("refresh-atual"),
      token_expira_em: new Date(Date.now() + 30 * 60_000).toISOString(),
    });

    it("conectar outra conta do Mercado Livre não grava uma segunda linha", async () => {
      const memoria = clienteMemoria(conta());
      memoria.falharProximaLeitura();

      const outra = { access_token: "acesso", refresh_token: "refresh", expires_in: 21600, user_id: 77 };
      await expect(
        gravarContaMercadoLivre(memoria.client as never, "user-1", outra, "OUTRA"),
      ).rejects.toMatchObject({ codigo: "falha" });
      expect(memoria.linha).toMatchObject({ id_externo: "99", apelido: "APELIDO" });
    });

    it("não responde que falta conectar, e a próxima tentativa funciona", async () => {
      const memoria = clienteMemoria(conta());
      memoria.falharProximaLeitura();

      await expect(obterTokenValido(memoria.client as never, "user-1")).rejects.toMatchObject({ codigo: "falha" });
      await expect(obterTokenValido(memoria.client as never, "user-1")).resolves.toMatchObject({ ok: true });
    });

    it("depois de um invalid_grant, não pede para conectar de novo", async () => {
      const memoria = clienteMemoria({ ...conta(), token_expira_em: new Date(Date.now() - 1000).toISOString() });
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => {
          memoria.falharProximaLeitura();
          return Response.json({ error: "invalid_grant" }, { status: 400 });
        }),
      );

      await expect(obterTokenValido(memoria.client as never, "user-1")).rejects.toMatchObject({ codigo: "falha" });
    });
  });
});
