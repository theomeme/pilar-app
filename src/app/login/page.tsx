import Image from "next/image";
import Link from "next/link";
import arco from "@/assets/arco.jpg";
import { BotaoLinkAcesso } from "@/components/botao-link-acesso";
import { campo, titulo } from "@/components/estilos";
import { Marca } from "@/components/marca";
import { enviarLink } from "./actions";

export const metadata = { title: "Entrar · Pilar" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ enviado?: string; erro?: string }>;
}) {
  const { enviado, erro } = await searchParams;

  return (
    <div className="flex min-h-dvh flex-col lg:grid lg:grid-cols-[minmax(28rem,2fr)_3fr]">
      <div className="relative h-52 shrink-0 sm:h-72 lg:order-last lg:h-auto">
        <Image
          src={arco}
          alt=""
          fill
          priority
          sizes="(min-width: 1024px) 60vw, 100vw"
          className="object-cover object-[72%_60%] lg:object-[74%_50%] dark:brightness-[.54] dark:saturate-[1.4]"
        />
      </div>
      <main className="flex flex-1 flex-col px-6 py-8 lg:px-12">
        <div className="mx-auto w-full max-w-[23rem]">
          <Marca />
        </div>
        <div className="mx-auto w-full max-w-[23rem] py-10 lg:my-auto">
          {enviado ? (
            <>
              <h1 className={titulo}>Confira seu e-mail</h1>
              <p role="status" className="mt-4 text-suave">
                Enviamos um link de acesso para o seu e-mail. Abra-o neste mesmo navegador para
                entrar.
              </p>
              <p className="mt-8 border-t border-borda pt-6 text-sm text-suave">
                Não chegou? Veja a caixa de spam ou{" "}
                <Link href="/login" className="font-medium text-destaque underline">
                  peça outro link
                </Link>
                .
              </p>
            </>
          ) : (
            <>
              <h1 className={titulo}>Entre na sua conta</h1>
              <p className="mt-3 text-suave">Nunca venda a mesma peça duas vezes.</p>
              <form action={enviarLink} className="mt-8 flex flex-col">
                <label htmlFor="email" className="text-sm font-medium">
                  E-mail
                </label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="voce@exemplo.com"
                  aria-describedby={erro ? "email-erro email-ajuda" : "email-ajuda"}
                  className={`mt-2 ${campo}`}
                />
                {erro && (
                  <p id="email-erro" role="alert" className="mt-2 text-sm text-erro">
                    {erro === "email"
                      ? "Informe um e-mail."
                      : "Não foi possível enviar o link. Tente de novo."}
                  </p>
                )}
                <p id="email-ajuda" className="mt-2 mb-6 text-sm text-suave">
                  Você entra pelo link que enviamos, sem senha.
                </p>
                <BotaoLinkAcesso />
              </form>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
