#!/usr/bin/env bash
# Checagem somente leitura: a instância de verificação vale a pena ser dirigida?
# Uso: .claude/skills/verify-pilar/scripts/doctor.sh   (sai com 1 se algo falhar)
set -uo pipefail

RAIZ="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
ESTADO="$RAIZ/.verify/estado"
falhas=0
ok() { echo "ok    $1"; }
falha() { echo "FALHA $1"; falhas=1; }

[ -f "$ESTADO/supabase.env" ] || { echo "FALHA nenhuma instância iniciada por iniciar.sh"; exit 1; }
# shellcheck disable=SC1091
set -a; . "$ESTADO/supabase.env"; set +a
URL="$(cat "$ESTADO/url")"
PID="$(cat "$ESTADO/next.pid" 2>/dev/null || echo)"

echo "commit $(git -C "$RAIZ" rev-parse --short HEAD) · app $URL · pid $PID"

if [ -n "$PID" ] && kill -0 "$PID" 2>/dev/null; then ok "next dev vivo (iniciado por nós)"; else falha "next dev (pid $PID) não está rodando"; fi

if curl -s "$URL/login" | grep -q "Receber link de acesso"; then ok "tela de login responde em $URL"; else falha "tela de login não responde em $URL"; fi

if curl -s -o /dev/null -w '%{http_code}' "$URL/painel" -H 'cookie:' --max-redirs 0 | grep -qE '30[37]'; then
  ok "rota protegida redireciona sem sessão"
else
  falha "/painel não redireciona para /login sem sessão"
fi

if curl -sf "$API_URL/auth/v1/health" -H "apikey: $ANON_KEY" >/dev/null; then ok "Supabase Auth saudável"; else falha "Supabase Auth não responde em $API_URL"; fi

if curl -s "$API_URL/rest/v1/" -H "apikey: $SERVICE_ROLE_KEY" -H "authorization: Bearer $SERVICE_ROLE_KEY" | grep -q '/rpc/registrar_venda_manual'; then
  ok "migrations aplicadas (função registrar_venda_manual exposta)"
else
  falha "função registrar_venda_manual ausente: confira $RAIZ/.verify/estado/supabase-start.log"
fi

if curl -sf "$MAILPIT_URL/api/v1/info" >/dev/null; then ok "Mailpit captura e-mails em $MAILPIT_URL"; else falha "Mailpit não responde em $MAILPIT_URL"; fi

exit $falhas
