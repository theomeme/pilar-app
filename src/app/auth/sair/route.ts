import { NextResponse, type NextRequest } from "next/server";
import { limparConfirmacao } from "@/lib/confirmacao-login";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  await limparConfirmacao();
  return NextResponse.redirect(new URL("/login", request.url), { status: 303 });
}
