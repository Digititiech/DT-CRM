#!/bin/bash
# Runs once on first start: a separate database and user for GOWA sessions.
set -euo pipefail
psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" <<SQL
CREATE ROLE gowa LOGIN PASSWORD '${GOWA_DB_PASSWORD}';
CREATE DATABASE gowa OWNER gowa;
SQL
