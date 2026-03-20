#!/usr/bin/env bash
# Úplný restart: PostgreSQL od nuly (smazání dat) + nový seed + npm run dev
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "==> Uvolnění portů 3012 a 3013"
for p in 3012 3013; do
  if command -v lsof >/dev/null 2>&1; then
    lsof -ti:"$p" 2>/dev/null | xargs kill -9 2>/dev/null || true
  fi
done

echo "==> Zastavení kontejneru a smazání datového svazku Postgres"
docker compose down -v 2>/dev/null || true
# Když hlásí „volume still in use“, zkusit odstranit ručně
if docker volume ls -q 2>/dev/null | grep -q questlayer-2-5d_postgres-data; then
  docker volume rm questlayer-2-5d_postgres-data 2>/dev/null || {
    echo "    (volume se nepodařilo smazat — zastav ostatní kontejnery používající Postgres, pak znovu: docker volume rm questlayer-2-5d_postgres-data)"
  }
fi

docker compose up -d

echo "==> Čekání na připravenost Postgres (max 60 s)"
for i in $(seq 1 60); do
  if docker compose exec -T postgres pg_isready -U questlayer -d questlayer >/dev/null 2>&1; then
    echo "    Postgres OK"
    break
  fi
  if [ "$i" -eq 60 ]; then
    echo "Postgres nenaběhl včas." >&2
    exit 1
  fi
  sleep 1
done

export DATABASE_URL="${DATABASE_URL:-postgres://questlayer:questlayer@localhost:5433/questlayer}"
echo "==> Načtení schématu a seedu ($DATABASE_URL)"
npm run db:seed

echo ""
echo "==> Spouštím backend (3013) + frontend (3012). Ukonči Ctrl+C."
echo "    Mapa: http://localhost:3012"
exec npm run dev
