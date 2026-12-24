import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { COOKIE_TEMA, lerTema, VALIDADE_TEMA_S } from "@/lib/tema";

export async function middleware(request: NextRequest) {
  const response = await updateSession(request);

  // O Safari apaga em 7 dias o cookie gravado por script. Reenviado pelo servidor, ele dura um ano.
  const tema = request.cookies.get(COOKIE_TEMA)?.value;
  if (tema && request.headers.get("sec-fetch-dest") === "document") {
    response.cookies.set(COOKIE_TEMA, lerTema(tema), { path: "/", maxAge: VALIDADE_TEMA_S, sameSite: "lax" });
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
