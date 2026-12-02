#!/bin/sh
set -e

create_service_db() {
  db_name="$1"
  role_name="$2"
  role_password="$3"

  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
    DO \$\$
    BEGIN
      IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${role_name}') THEN
        CREATE ROLE ${role_name} WITH LOGIN PASSWORD '${role_password}';
      END IF;
    END
    \$\$;
EOSQL

  if ! psql -tAc "SELECT 1 FROM pg_database WHERE datname = '${db_name}'" --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" | grep -q 1; then
    psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
      -c "CREATE DATABASE \"${db_name}\" OWNER \"${role_name}\";"
  fi

  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
    REVOKE ALL ON DATABASE "${db_name}" FROM PUBLIC;
    GRANT CONNECT, TEMP, CREATE ON DATABASE "${db_name}" TO "${role_name}";
EOSQL

  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "${db_name}" <<-EOSQL
    CREATE EXTENSION IF NOT EXISTS "pgcrypto";
    ALTER SCHEMA public OWNER TO "${role_name}";
    GRANT ALL ON SCHEMA public TO "${role_name}";
EOSQL
}

# 1. Auth Service
create_service_db "${AUTH_DB_NAME:-auth_db}" "${AUTH_DB_USER:-auth_role}" "${AUTH_DB_PASSWORD:-auth_example_password}"

# 2. Profile Service
create_service_db "${PROFILE_DB_NAME:-profile_db}" "${PROFILE_DB_USER:-profile_role}" "${PROFILE_DB_PASSWORD:-profile_example_password}"

# 3. Catalog Service
create_service_db "${CATALOG_DB_NAME:-catalog_db}" "${CATALOG_DB_USER:-catalog_role}" "${CATALOG_DB_PASSWORD:-catalog_example_password}"

# 4. Scheduling Service
create_service_db "${SCHEDULING_DB_NAME:-scheduling_db}" "${SCHEDULING_DB_USER:-scheduling_role}" "${SCHEDULING_DB_PASSWORD:-scheduling_example_password}"

# 5. Payment Service
create_service_db "${PAYMENT_DB_NAME:-payment_db}" "${PAYMENT_DB_USER:-payment_role}" "${PAYMENT_DB_PASSWORD:-payment_example_password}"

# 6. Notification Service
create_service_db "${NOTIFICATION_DB_NAME:-notification_db}" "${NOTIFICATION_DB_USER:-notification_role}" "${NOTIFICATION_DB_PASSWORD:-notification_example_password}"

# 7. Booking Process Service
create_service_db "${BOOKING_DB_NAME:-booking_db}" "${BOOKING_DB_USER:-booking_role}" "${BOOKING_DB_PASSWORD:-booking_example_password}"

# 8. Care Record Service
create_service_db "${CARE_RECORD_DB_NAME:-care_record_db}" "${CARE_RECORD_DB_USER:-care_record_role}" "${CARE_RECORD_DB_PASSWORD:-care_record_example_password}"

# 9. eKYC Service
create_service_db "${EKYC_DB_NAME:-ekyc_db}" "${EKYC_DB_USER:-ekyc_role}" "${EKYC_DB_PASSWORD:-ekyc_example_password}"
