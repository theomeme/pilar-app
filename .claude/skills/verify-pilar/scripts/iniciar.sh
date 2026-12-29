#!/usr/bin/env bash
# Sobe uma instância do Pilar só para verificação:
# Supabase local (Docker) + next dev na porta 3100, com as variáveis apontando para o Supabase local.
# Uso: .claude/skills/verify-pilar/scripts/iniciar.sh
set -euo pipefail

RAIZ="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
PORTA="${PILAR_VERIFY_PORT:-3100}"
ESTADO="$RAIZ/.verify/estado"
export SUPABASE_TELEMETRY_DISABLED=1 DO_NOT_TRACK=1
cd "$RAIZ"

if [ -f "$ESTADO/next.pid" ] && kill -0 "$(cat "$ESTADO/next.pid")" 2>/dev/null; then
  echo "Já existe uma instância de verificação (pid $(cat "$ESTADO/next.pid")). Rode doctor.sh ou encerrar.sh." >&2
  exit 1
fi
mkdir -p "$ESTADO"

docker info >/dev/null 2>&1 || { echo "Docker não está rodando. Inicie o Docker e tente de novo." >&2; exit 1; }

if curl -s -o /dev/null "http://localhost:$PORTA"; then
  echo "A porta $PORTA já está em uso por outro processo. Use PILAR_VERIFY_PORT=<outra> (e libere o redirect em supabase/config.jsonc)." >&2
  exit 1
fi

# Um segundo `next dev` na mesma pasta disputa o diretório .next: recusamos em vez de atrapalhar o dev do vendedor.
for pid in $(pgrep -f "next dev" || true); do
  if [ "$(readlink "/proc/$pid/cwd" 2>/dev/null || lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')" = "$RAIZ" ]; then
    echo "Já há um 'next dev' (pid $pid) rodando nesta pasta. Pare-o ou verifique em outro checkout." >&2
    exit 1
  fi
done

if ! npx supabase status >/dev/null 2>&1; then
  echo "Subindo o Supabase local (aplica as migrations de supabase/migrations)..."
  npx supabase start >"$ESTADO/supabase-start.log" 2>&1 || { tail -20 "$ESTADO/supabase-start.log" >&2; exit 1; }
  touch "$ESTADO/supabase-iniciado-por-nos"
fi
npx supabase status -o env 2>/dev/null | grep -E '^[A-Z_]+=' >"$ESTADO/supabase.env"
# shellcheck disable=SC1091
set -a; . "$ESTADO/supabase.env"; set +a

[ -d node_modules ] || npm ci

# Variáveis do processo têm prioridade sobre o .env.local do vendedor, que fica intacto.
# As vazias impedem que uma chave do .env.local entre na verificação local ou que ela sincronize contas.
NEXT_PUBLIC_SUPABASE_URL="$API_URL" \
NEXT_PUBLIC_SUPABASE_ANON_KEY="$ANON_KEY" \
NEXT_PUBLIC_SITE_URL="http://localhost:$PORTA" \
LOGIN_COM_CODIGO=1 \
SUPABASE_SECRET_KEY= \
SUPABASE_SYNC_KEY= SYNC_SECRET= SYNC_VENDAS= SYNC_PAUSA= \
NEXT_TELEMETRY_DISABLED=1 \
  setsid npx next dev -p "$PORTA" >"$ESTADO/next.log" 2>&1 < /dev/null &
echo $! >"$ESTADO/next.pid"
echo "http://localhost:$PORTA" >"$ESTADO/url"

# Pronto = a tela de login renderiza (primeira compilação do next dev leva ~10-30 s).
for _ in $(seq 1 90); do
  if curl -s "http://localhost:$PORTA/login" | grep -q "Receber link de acesso"; then
    echo "Pilar pronto em http://localhost:$PORTA (Mailpit: $MAILPIT_URL)"
    exit 0
  fi
  kill -0 "$(cat "$ESTADO/next.pid")" 2>/dev/null || { tail -30 "$ESTADO/next.log" >&2; exit 1; }
  sleep 2
done
echo "O app não ficou pronto em 180 s. Veja $ESTADO/next.log" >&2
exit 1
