import type { createClient } from "@/lib/supabase/server";
import { cifrar, decifrar, ErroCripto } from "./cripto";
import { ErroMercadoLivre, renovarTokens, type TokensMl } from "./oauth";

type Cliente = Awaited<ReturnType<typeof createClient>>;

const FOLGA_RENOVACAO_MS = 5 * 60 * 1000;
const ESPERA_RENOVACAO_MS = 5_000;
const INTERVALO_RENOVACAO_MS = 500;

export type ContaMercadoLivre = {
  id: string;
  user_id: string;
  apelido: string | null;
  id_externo: string | null;
  access_token_cifrado: string | null;
  refresh_token_cifrado: string | null;
  token_expira_em: string | null;
};

export type TokenValido =
  | { ok: true; accessToken: string; contaId: string; idExterno: string }
  | { ok: false; motivo: "ausente" | "reconectar" };

function precisaRenovar(expiraEm: string | null, agora = Date.now()): boolean {
  if (!expiraEm) return true;
  const instante = Date.parse(expiraEm);
  if (Number.isNaN(instante)) return true;
  return instante - agora < FOLGA_RENOVACAO_MS;
}

export async function gravarContaMercadoLivre(
  supabase: Cliente,
  userId: string,
  tokens: TokensMl,
  apelido: string | null,
): Promise<void> {
  const agora = new Date();
  const linha = {
    user_id: userId,
    canal: "mercado_livre" as const,
    id_externo: String(tokens.user_id),
    apelido,
    access_token_cifrado: cifrar(tokens.access_token),
    refresh_token_cifrado: cifrar(tokens.refresh_token),
    token_expira_em: new Date(agora.getTime() + tokens.expires_in * 1000).toISOString(),
    escopos: tokens.scope ?? null,
    atualizada_em: agora.toISOString(),
  };

  const { data: existente, error: erroLeitura } = await supabase
    .from("contas_canal")
    .select("id")
    .eq("user_id", userId)
    .eq("canal", "mercado_livre")
    .maybeSingle();
  if (erroLeitura) throw new ErroMercadoLivre("falha");

  const { error } = existente
    ? await supabase.from("contas_canal").update(linha).eq("id", existente.id).eq("user_id", userId)
    : await supabase.from("contas_canal").insert(linha);

  if (error) throw new ErroMercadoLivre("falha");
}

/** Null quer dizer que não há conta. Se a leitura falha, lança erro. */
async function lerConta(supabase: Cliente, userId: string): Promise<ContaMercadoLivre | null> {
  const { data, error } = await supabase
    .from("contas_canal")
    .select(
      "id, user_id, apelido, id_externo, access_token_cifrado, refresh_token_cifrado, token_expira_em",
    )
    .eq("user_id", userId)
    .eq("canal", "mercado_livre")
    .maybeSingle();
  if (error) throw new ErroMercadoLivre("falha");
  return data;
}

async function gravarTokensRenovados(
  supabase: Cliente,
  conta: ContaMercadoLivre,
  tokens: TokensMl,
): Promise<void> {
  const agora = new Date();
  const { error } = await supabase
    .from("contas_canal")
    .update({
      access_token_cifrado: cifrar(tokens.access_token),
      refresh_token_cifrado: cifrar(tokens.refresh_token),
      token_expira_em: new Date(agora.getTime() + tokens.expires_in * 1000).toISOString(),
      escopos: tokens.scope ?? null,
      atualizada_em: agora.toISOString(),
    })
    .eq("id", conta.id)
    .eq("user_id", conta.user_id)
    .eq("id_externo", conta.id_externo)
    .eq("refresh_token_cifrado", conta.refresh_token_cifrado);
  if (error) throw new ErroMercadoLivre("falha");
}

function tokenDaConta(conta: ContaMercadoLivre): TokenValido {
  if (!conta.access_token_cifrado || !conta.refresh_token_cifrado) {
    return { ok: false, motivo: "reconectar" };
  }
  if (!conta.id_externo) return { ok: false, motivo: "reconectar" };
  try {
    return {
      ok: true,
      accessToken: decifrar(conta.access_token_cifrado),
      contaId: conta.id,
      idExterno: conta.id_externo,
    };
  } catch (erro) {
    if (erro instanceof ErroCripto) return { ok: false, motivo: "reconectar" };
    throw erro;
  }
}

async function renovarConta(supabase: Cliente, conta: ContaMercadoLivre, prazo: number): Promise<TokenValido> {
  if (!conta.refresh_token_cifrado) return { ok: false, motivo: "reconectar" };

  let refresh: string;
  try {
    refresh = decifrar(conta.refresh_token_cifrado);
  } catch {
    return { ok: false, motivo: "reconectar" };
  }

  try {
    const tokens = await renovarTokens(refresh, prazo);
    if (!conta.id_externo || String(tokens.user_id) !== conta.id_externo) return { ok: false, motivo: "reconectar" };
    await gravarTokensRenovados(supabase, conta, tokens);
    return {
      ok: true,
      accessToken: tokens.access_token,
      contaId: conta.id,
      idExterno: conta.id_externo,
    };
  } catch (erro) {
    if (erro instanceof ErroMercadoLivre && erro.codigo === "invalid_grant") {
      // Outra renovação pode ter gravado tokens novos; o refresh antigo deixa de valer.
      const atual = await lerConta(supabase, conta.user_id);
      if (atual && !precisaRenovar(atual.token_expira_em)) return tokenDaConta(atual);
      return { ok: false, motivo: "reconectar" };
    }
    throw erro;
  }
}

/** False quer dizer que outro servidor está renovando agora. */
async function reservarRenovacao(supabase: Cliente, conta: ContaMercadoLivre): Promise<boolean> {
  const { data, error } = await supabase.rpc("reservar_renovacao_token", {
    p_user_id: conta.user_id,
    p_conta_id: conta.id,
  });
  if (error) throw new ErroMercadoLivre("falha");
  return data === true;
}

/** Se falhar, a reserva vence sozinha em 30 segundos. */
async function liberarRenovacao(supabase: Cliente, conta: ContaMercadoLivre): Promise<void> {
  await supabase
    .from("contas_canal")
    .update({ renovando_ate: null })
    .eq("id", conta.id)
    .eq("user_id", conta.user_id)
    .eq("id_externo", conta.id_externo);
}

/**
 * Devolve um access token utilizável. Renova se faltar menos de 5 minutos.
 *
 * O refresh token do Mercado Livre vale uma vez só, e a importação do vendedor pode rodar junto
 * com a rotina do servidor. Quem reserva no banco renova; os outros esperam o token novo.
 */
export async function obterTokenValido(
  supabase: Cliente,
  userId: string,
  { prazo = Infinity, acessoRecusado, contaEsperada }: {
    prazo?: number;
    acessoRecusado?: string;
    contaEsperada?: { contaId: string; idExterno: string };
  } = {},
): Promise<TokenValido> {
  const desistirEm = Math.min(Date.now() + ESPERA_RENOVACAO_MS, prazo);
  function lerToken(conta: ContaMercadoLivre): TokenValido | null {
    if (!conta.id_externo || (contaEsperada && (conta.id !== contaEsperada.contaId || conta.id_externo !== contaEsperada.idExterno))) {
      return { ok: false, motivo: "reconectar" };
    }
    if (precisaRenovar(conta.token_expira_em)) return null;
    const token = tokenDaConta(conta);
    return token.ok && token.accessToken === acessoRecusado ? null : token;
  }

  for (;;) {
    const conta = await lerConta(supabase, userId);
    if (!conta) return { ok: false, motivo: "ausente" };
    const token = lerToken(conta);
    if (token) return token;
    if (Date.now() >= prazo) throw new ErroMercadoLivre("prazo");

    if (await reservarRenovacao(supabase, conta)) {
      try {
        // Outro servidor pode ter terminado entre a leitura e a reserva: o refresh lido já foi gasto.
        const atual = await lerConta(supabase, userId);
        if (!atual) return { ok: false, motivo: "ausente" };
        if (atual.id !== conta.id || atual.id_externo !== conta.id_externo) return { ok: false, motivo: "reconectar" };
        return lerToken(atual) ?? await renovarConta(supabase, atual, prazo);
      } finally {
        await liberarRenovacao(supabase, conta);
      }
    }

    if (Date.now() >= desistirEm) throw new ErroMercadoLivre("falha");
    await new Promise((continuar) => setTimeout(continuar, INTERVALO_RENOVACAO_MS));
  }
}

export function contaPrecisaReconectar(conta: {
  access_token_cifrado: string | null;
  refresh_token_cifrado: string | null;
}): boolean {
  if (!conta.access_token_cifrado || !conta.refresh_token_cifrado) return true;
  try {
    decifrar(conta.access_token_cifrado);
    decifrar(conta.refresh_token_cifrado);
    return false;
  } catch {
    return true;
  }
}
