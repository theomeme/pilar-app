import type { NextConfig } from "next";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const supabaseOrigin = (() => {
  try {
    return supabaseUrl ? new URL(supabaseUrl).origin : "";
  } catch {
    return "";
  }
})();

function montarCsp() {
  const emProducao = process.env.NODE_ENV === "production";
  const origensLocais = emProducao
    ? []
    : ["http://127.0.0.1:*", "http://localhost:*", "ws://127.0.0.1:*", "ws://localhost:*"];

  const connectSrc = [
    "'self'",
    "https://*.supabase.co",
    "wss://*.supabase.co",
    ...origensLocais,
    supabaseOrigin,
    supabaseOrigin.replace(/^http/, "ws"),
  ]
    .filter(Boolean)
    .join(" ");

  const scriptSrc = ["'self'", "'unsafe-inline'", emProducao ? "" : "'unsafe-eval'"]
    .filter(Boolean)
    .join(" ");

  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    // As fotos das peças vêm do Mercado Livre.
    "img-src 'self' data: blob: https://*.mlstatic.com",
    "font-src 'self'",
    `connect-src ${connectSrc}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join("; ");
}

function cabecalhosDeSeguranca() {
  return [
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
    { key: "Content-Security-Policy", value: montarCsp() },
  ];
}

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: "/:path*",
        headers: cabecalhosDeSeguranca(),
      },
    ];
  },
};

export default nextConfig;
