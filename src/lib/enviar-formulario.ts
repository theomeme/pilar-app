import { startTransition, type FormEvent } from "react";

/**
 * Envia o formulário sem apagar o que o vendedor digitou. Só com `action`, o React limpa os campos
 * quando a ação termina, mesmo que ela tenha devolvido erro.
 */
export function enviarSemLimpar(enviar: (dados: FormData) => void) {
  return (evento: FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    const dados = new FormData(evento.currentTarget);
    startTransition(() => enviar(dados));
  };
}
