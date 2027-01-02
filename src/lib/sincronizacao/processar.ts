import { createClienteSincronizacao, type ClienteSincronizacao } from "@/lib/supabase/sincronizacao";
import { codigoDoErro } from "./erros";
import { sincronizacaoLiberada } from "./opcoes";
import { processarPausas } from "./pausas";
import { processarVendas } from "./vendas";

// A rota tem 60 segundos. A folga é para a etapa em curso terminar.
const TEMPO_MS = 40_000;

/** A linha de `sincronizacao_conta` que uma etapa recebe. */
export type ContaSincronizada = {
  conta_id: string;
  user_id: string;
  vendas_conferidas_em: string | null;
  vendas_desde: string | null;
  ultimo_erro: string | null;
  atualizada_em: string;
};

/**
 * Uma etapa da sincronização de uma conta. Depois de `prazo`, não começa trabalho novo: a próxima
 * execução continua.
 */
export type Etapa = (supabase: ClienteSincronizacao, conta: ContaSincronizada, prazo: number) => Promise<void>;

/**
 * Sincroniza as contas que ligaram alguma opção, ou só a de `userId`. O erro de uma conta não para
 * as outras. As vendas vêm antes: são elas que zeram o estoque e pedem as pausas.
 */
export async function processarSincronizacao({ userId, vendaSimuladaEm }: { userId?: string; vendaSimuladaEm?: string | null } = {}) {
  const resultado: { contas: number; adiadas: number; falhas: number; vendaSimulada?: "descontada" | "ja_descontada" | "ignorada" | "ausente" } = {
    contas: 0, adiadas: 0, falhas: 0,
  };
  const vendas = sincronizacaoLiberada("vendas");
  const pausa = sincronizacaoLiberada("pausa");
  if (!vendas && !pausa) return resultado;

  const prazo = Date.now() + TEMPO_MS;
  const supabase = createClienteSincronizacao();
  const ligadas = [vendas && "vendas_ativas.is.true", pausa && "pausa_ativa.is.true"].filter(Boolean);
  let consulta = supabase
    .from("sincronizacao_conta")
    .select("conta_id, user_id, vendas_ativas, pausa_ativa, vendas_conferidas_em, vendas_desde, ultimo_erro, atualizada_em")
    .or(ligadas.join(","))
    // Quem espera há mais tempo vai primeiro: o que não couber no prazo não fica sempre para trás.
    .order("vendas_conferidas_em", { ascending: true, nullsFirst: true });
  if (userId) consulta = consulta.eq("user_id", userId);

  const [{ data: contas, error }, verificacoes] = await Promise.all([
    consulta,
    pausa ? supabase.rpc("contas_com_pausas_em_verificacao", { p_user_id: userId ?? null }) : null,
  ]);
  if (error) throw new Error(`sincronizacao_conta: ${error.code}`);
  if (verificacoes?.error) throw new Error(`pausas_em_verificacao: ${verificacoes.error.code}`);

  const emVerificacao = new Set<string>();
  for (const { conta_id, user_id } of verificacoes?.data ?? []) {
    emVerificacao.add(conta_id);
    if (!contas.some((conta) => conta.conta_id === conta_id)) {
      contas.push({
        conta_id, user_id, pausa_ativa: false, vendas_ativas: false, vendas_conferidas_em: null,
        vendas_desde: null, ultimo_erro: null, atualizada_em: "",
      });
    }
  }

  for (const conta of contas) {
    if (Date.now() >= prazo) {
      resultado.adiadas += 1;
      continue;
    }
    resultado.contas += 1;

    const etapas: [string, Etapa][] = [];
    if (vendas && conta.vendas_ativas) {
      etapas.push(["vendas", async (supabase, atual, prazo) => {
        const vista = await processarVendas(supabase, atual, prazo, vendaSimuladaEm);
        if (vista) resultado.vendaSimulada = vista;
      }]);
    }
    if (pausa && (conta.pausa_ativa || emVerificacao.has(conta.conta_id))) etapas.push(["pausas", processarPausas]);
    for (const [nome, etapa] of etapas) {
      try {
        await etapa(supabase, conta, prazo);
      } catch (erro) {
        resultado.falhas += 1;
        console.error(`Sincronização: ${nome} da conta ${conta.conta_id} falhou (${codigoDoErro(erro)}).`);
      }
    }
  }
  return resultado;
}
