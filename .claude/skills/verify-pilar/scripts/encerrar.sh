#!/usr/bin/env bash
# Derruba só o que iniciar.sh subiu. As evidências em .verify/evidencias/ ficam.
# Uso: .claude/skills/verify-pilar/scripts/encerrar.sh
set -uo pipefail

RAIZ="$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
ESTADO="$RAIZ/.verify/estado"
export SUPABASE_TELEMETRY_DISABLED=1 DO_NOT_TRACK=1
cd "$RAIZ"

if [ -f "$ESTADO/next.pid" ]; then
  PID="$(cat "$ESTADO/next.pid")"
  # setsid deu ao next dev um grupo próprio: matamos o grupo inteiro (npx, next e workers), nada mais.
  kill -TERM -- "-$PID" 2>/dev/null || kill -TERM "$PID" 2>/dev/null || true
  for _ in $(seq 1 10); do kill -0 "$PID" 2>/dev/null || break; sleep 1; done
  kill -KILL -- "-$PID" 2>/dev/null || true
  echo "next dev (pid $PID) encerrado"
fi

if [ -f "$ESTADO/supabase-iniciado-por-nos" ]; then
  npx supabase stop >/dev/null 2>&1 && echo "Supabase local parado (os dados do volume Docker continuam)"
else
  echo "Supabase local já estava rodando antes: deixado como estava"
fi

rm -rf "$ESTADO"
echo "Evidências preservadas em $RAIZ/.verify/evidencias/"
