type Mensagem = "acesso-confirmado" | "entrando";

const CANAL = "pilar-login";
const ESPERA_RESPOSTA_MS = 500;

export function aguardarConfirmacao(aoConfirmar: () => void): () => void {
  const canal = new BroadcastChannel(CANAL);
  canal.onmessage = ({ data }: MessageEvent<Mensagem>) => {
    if (data !== "acesso-confirmado") return;
    canal.postMessage("entrando" satisfies Mensagem);
    aoConfirmar();
  };
  return () => canal.close();
}

export function avisarConfirmacao(): Promise<boolean> {
  return new Promise((resolve) => {
    const canal = new BroadcastChannel(CANAL);
    const encerrar = (respondeu: boolean) => {
      clearTimeout(espera);
      canal.close();
      resolve(respondeu);
    };
    const espera = setTimeout(() => encerrar(false), ESPERA_RESPOSTA_MS);
    canal.onmessage = ({ data }: MessageEvent<Mensagem>) => {
      if (data === "entrando") encerrar(true);
    };
    canal.postMessage("acesso-confirmado" satisfies Mensagem);
  });
}
