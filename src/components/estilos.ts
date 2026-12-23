const botaoBase =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60";

export const campo =
  "min-h-12 w-full rounded-lg border border-contorno bg-superficie px-3 py-2.5 text-base font-normal text-tinta placeholder:text-suave hover:border-tinta focus:border-primaria focus:outline-2 focus:-outline-offset-1 focus:outline-primaria";
export const botao = `${botaoBase} bg-primaria text-sobre-primaria enabled:hover:bg-primaria-ativa [a&]:hover:bg-primaria-ativa`;
export const botaoSecundario = `${botaoBase} border border-contorno bg-superficie text-tinta enabled:hover:bg-nevoa [a&]:hover:bg-nevoa`;
export const botaoPerigo = `${botaoBase} bg-erro text-superficie enabled:hover:opacity-90`;
export const cartao = "rounded-2xl border border-borda bg-superficie p-5 shadow-cartao";
export const textoSuave = "text-sm text-suave";
export const titulo = "text-[1.75rem] leading-tight font-bold tracking-tight text-tinta sm:text-[2rem]";

const seloBase =
  "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium";
export const selo = {
  sucesso: `${seloBase} bg-sucesso-fundo text-sucesso`,
  aviso: `${seloBase} bg-aviso-fundo text-aviso`,
  neutro: `${seloBase} bg-nevoa text-suave`,
  info: `${seloBase} bg-[#e8f1f8] text-primaria dark:bg-nevoa dark:text-destaque`,
};
