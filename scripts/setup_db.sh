#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

# Senha do papel hotel_app. Sem valor padrão: segredo não fica versionado. Como usar:
#   1. Gere a senha: openssl rand -hex 32
#   2. Se services/core-service/.env usa o papel hotel_app, ponha-a em POSTGRES_PASSWORD antes:
#      o migrate do fim deste script lê o .env e falharia com a senha antiga.
#   3. HOTEL_APP_PASSWORD='<senha>' bash scripts/setup_db.sh
# Rodar de novo com outro valor troca a senha do papel.
if [ -z "${HOTEL_APP_PASSWORD:-}" ]; then
  echo "Erro: defina HOTEL_APP_PASSWORD com a senha do papel hotel_app." >&2
  exit 1
fi

sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname = 'hotel_app'" | grep -q 1 || \
  sudo -u postgres psql -c "CREATE ROLE hotel_app WITH LOGIN;"

# Pela entrada padrão, e não por -c: argumento de comando aparece na lista de processos.
# log_statement: o servidor pode registrar DDL, e a senha iria junto. Aspa simples vira duas.
QUOTE="'"
printf "SET log_statement = 'none';\nSET standard_conforming_strings = on;\nALTER ROLE hotel_app WITH LOGIN PASSWORD '%s';\n" \
  "${HOTEL_APP_PASSWORD//$QUOTE/$QUOTE$QUOTE}" | sudo -u postgres psql -v ON_ERROR_STOP=1
unset HOTEL_APP_PASSWORD # o npm abaixo não precisa dela

sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname = 'hotel_db'" | grep -q 1 || \
  sudo -u postgres createdb hotel_db

sudo -u postgres psql -d hotel_db -c "GRANT CONNECT ON DATABASE hotel_db TO hotel_app;"
sudo -u postgres psql -d hotel_db -c "GRANT USAGE, CREATE ON SCHEMA public TO hotel_app;"
sudo -u postgres psql -d hotel_db -c "GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO hotel_app;"
sudo -u postgres psql -d hotel_db -c "GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO hotel_app;"
sudo -u postgres psql -d hotel_db -c "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO hotel_app;"
sudo -u postgres psql -d hotel_db -c "ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE ON SEQUENCES TO hotel_app;"

sudo -u postgres psql -d hotel_db -c "CREATE EXTENSION IF NOT EXISTS \"uuid-ossp\";"
sudo -u postgres psql -d hotel_db -c "CREATE EXTENSION IF NOT EXISTS btree_gist;"

npm --prefix services/core-service install
node services/core-service/command.js migrate
npm --prefix services/core-service run seed:db
