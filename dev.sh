#!/usr/bin/env bash
# ──────────────────────────────────────────────────────────────────────────────
# dev.sh  –  Helpers pour l'environnement de développement AMC
# ──────────────────────────────────────────────────────────────────────────────
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

cmd="${1:-help}"

case "$cmd" in
  up)
    echo "▶  Démarrage des services (avec build)…"
    docker compose up --build
    ;;
  up:d)
    echo "▶  Démarrage en arrière-plan…"
    docker compose up --build -d
    ;;
  down)
    echo "■  Arrêt des services…"
    docker compose down
    ;;
  reset)
    echo "⚠  Suppression complète (volumes inclus)…"
    docker compose down -v --remove-orphans
    ;;
  logs)
    docker compose logs -f "${2:-}"
    ;;
  shell:backend)
    docker compose exec backend bash
    ;;
  shell:db)
    docker compose exec db psql -U "${POSTGRES_USER:-amc}" -d "${POSTGRES_DB:-amc_db}"
    ;;
  ps)
    docker compose ps
    ;;
  *)
    echo "Usage: $0 {up|up:d|down|reset|logs [service]|shell:backend|shell:db|ps}"
    ;;
esac
