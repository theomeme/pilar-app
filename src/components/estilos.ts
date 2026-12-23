const botaoBase =
  "inline-flex min-h-11 items-center justify-center rounded-full px-5 font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60";

export const campo =
  "min-h-11 rounded-lg border border-contorno bg-superficie px-3 py-2 text-base font-normal placeholder:text-suave hover:border-tinta focus:border-destaque focus:outline-2 focus:-outline-offset-1 focus:outline-destaque";
export const botao = `${botaoBase} bg-primaria text-sobre-primaria enabled:hover:bg-primaria-ativa [a&]:hover:bg-primaria-ativa`;
export const botaoSecundario = `${botaoBase} border border-contorno enabled:hover:bg-nevoa [a&]:hover:bg-nevoa`;
export const botaoPerigo = `${botaoBase} bg-erro text-superficie enabled:hover:opacity-90`;
export const cartao = "rounded-2xl border border-borda bg-superficie p-5";
export const textoSuave = "text-sm text-suave";
export const titulo = "font-titulo text-4xl leading-tight tracking-tight";

const seloBase = "shrink-0 rounded-full px-2.5 py-0.5 text-sm";
export const selo = {
  sucesso: `${seloBase} bg-sucesso-fundo text-sucesso`,
  aviso: `${seloBase} bg-aviso-fundo text-aviso`,
  neutro: `${seloBase} bg-nevoa text-suave`,
};
