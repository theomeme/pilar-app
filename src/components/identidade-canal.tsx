import Image from "next/image";
import { Store } from "lucide-react";
import { isCanal, type Canal } from "@/lib/anuncio";

const EMBLEMAS: Record<Canal, string> = {
  mercado_livre: "/figma/mercado-livre.svg",
  enjoei: "/figma/enjoei.svg",
  amazon: "/figma/amazon.svg",
};

export function IdentidadeCanal({ canal, tamanho = 32 }: { canal: string; tamanho?: number }) {
  if (isCanal(canal)) {
    return <Image src={EMBLEMAS[canal]} width={tamanho} height={tamanho} alt="" className="shrink-0" unoptimized />;
  }

  return (
    <span className="inline-grid shrink-0 place-items-center rounded-full bg-nevoa text-destaque" style={{ width: tamanho, height: tamanho }} aria-hidden="true">
      <Store size={tamanho * 0.55} />
    </span>
  );
}
