"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { urlRetornoAuth } from "@/lib/url-retorno-auth";

export async function enviarLink(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  if (!email) redirect("/login?erro=email");

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: urlRetornoAuth(),
    },
  });

  if (error) redirect("/login?erro=envio");
  redirect("/login?enviado=1");
}
