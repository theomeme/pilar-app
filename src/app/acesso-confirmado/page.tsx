import { Marca } from "@/components/marca";
import { ConfirmacaoAcesso } from "./confirmacao-acesso";

export const metadata = { title: "Acesso confirmado · Pilar" };

export default function AcessoConfirmadoPage() {
  return (
    <main className="grid min-h-dvh place-items-center bg-superficie px-6 py-10">
      <div className="flex w-full max-w-[444px] flex-col items-center gap-8 text-center">
        <span className="text-destaque">
          <Marca />
        </span>
        <ConfirmacaoAcesso />
      </div>
    </main>
  );
}
