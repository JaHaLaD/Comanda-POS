#!/bin/bash
# Prueba los dos textos de Supabase en un PostgreSQL temporal. Uso: supabase/pruebas/correr.sh [carpeta-temporal]
set -euo pipefail
AQUI=$(cd "$(dirname "$0")" && pwd); D=${1:-$(mktemp -d)}/pg; BIN=$(ls -d /usr/lib/postgresql/*/bin | tail -1)
COMO=(); if [ "$(id -u)" = 0 ]; then mkdir -p "$D"; chmod 755 "$(dirname "$D")"; chown postgres "$D"; COMO=(runuser -u postgres --); fi
cd /; "${COMO[@]}" "$BIN/initdb" -D "$D" -U postgres -A trust >/dev/null
"${COMO[@]}" "$BIN/pg_ctl" -D "$D" -o "-p 54329 -c listen_addresses=127.0.0.1 -c unix_socket_directories=" -l "$D/log" -w start >/dev/null
[ -n "${DEJAR:-}" ] || trap '"${COMO[@]}" "$BIN/pg_ctl" -D "$D" -m fast stop >/dev/null' EXIT
P="psql -h 127.0.0.1 -p 54329 -U postgres -qX -v ON_ERROR_STOP=1"
$P -f "$AQUI/simular_supabase.sql"
if $P -f "$AQUI/../01_base.sql" 2>/dev/null; then echo "FALLA: debía exigir la cuenta de equipos"; exit 1; fi
$P -c "insert into auth.users values ('00000000-0000-0000-0000-000000000001','equipos@local')"
$P -f "$AQUI/../01_base.sql"
$P -c "insert into auth.users values ('00000000-0000-0000-0000-000000000009','intruso@local')"
$P -f "$AQUI/../02_sincronizar.sql"
echo "Segunda ejecución:"; $P -f "$AQUI/../01_base.sql" -f "$AQUI/../02_sincronizar.sql" 2>&1 | grep -v NOTICE
[ -z "${DEJAR:-}" ] || exit 0
$P -f "$AQUI/seguridad.sql" | grep -E "ok ·|FALLA"
$P -c "truncate public.usuarios, public.perfiles, public.turnos, public.autorizaciones, privado.pins, privado.sesiones"
cd "$AQUI/../.." && COMANDA_PG=1 npx vitest run supabase/pruebas/sincronizar.test.ts --reporter=verbose
