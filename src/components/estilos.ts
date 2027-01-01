const botaoBase =
  "inline-flex min-h-11 items-center justify-center gap-2.5 rounded-lg px-4 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-60 sm:px-5";

// Em tela de toque a letra dos campos sobe para 16px: com menos, o Safari do iPhone amplia a página ao tocar neles.
export const campo =
  "min-h-11 min-w-0 rounded-lg border border-contorno bg-superficie px-3 py-2 text-sm pointer-coarse:text-base placeholder:text-suave focus:border-destaque focus:outline-1 focus:-outline-offset-1 focus:outline-destaque";
export const botao = `${botaoBase} bg-primaria text-sobre-primaria enabled:hover:bg-primaria-ativa [a&]:hover:bg-primaria-ativa`;
export const botaoSecundario = `${botaoBase} border border-contorno bg-superficie text-destaque enabled:hover:bg-nevoa [a&]:hover:bg-nevoa`;
export const botaoTexto = `${botaoBase} text-destaque hover:bg-nevoa`;
export const botaoPerigo = `${botaoBase} bg-erro text-superficie enabled:hover:opacity-90`;
export const cartao = "rounded-2xl border border-borda bg-superficie p-5 md:p-7";
export const textoSuave = "text-sm leading-relaxed text-suave";
export const titulo = "text-2xl leading-tight font-bold tracking-tight md:text-[34px]";
export const subtitulo = "text-lg leading-tight font-bold md:text-xl";
export const linkAcao = "inline-flex items-center gap-2 text-sm font-bold text-destaque hover:underline";

const seloBase = "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs leading-tight font-bold";
const ponto = "before:size-1.5 before:rounded-full before:bg-current";

export const selo = {
  sucesso: `${seloBase} ${ponto} bg-sucesso-fundo text-sucesso`,
  aviso: `${seloBase} ${ponto} bg-aviso-fundo text-aviso`,
  neutro: `${seloBase} ${ponto} bg-nevoa text-suave`,
  manual: `${seloBase} ${ponto} bg-nevoa text-destaque`,
};
