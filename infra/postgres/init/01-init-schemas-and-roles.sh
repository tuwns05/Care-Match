#!/bin/sh
set -e

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-EOSQL
  CREATE EXTENSION IF NOT EXISTS "pgcrypto";

  -- Revoke all privileges on public schema from PUBLIC to enforce strict schema isolation
  REVOKE ALL ON SCHEMA public FROM PUBLIC;

  -- 1. Auth Service
  CREATE SCHEMA IF NOT EXISTS ${AUTH_DB_SCHEMA:-auth_db};
  DO \$\$
  BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${AUTH_DB_USER:-auth_role}') THEN
      CREATE ROLE ${AUTH_DB_USER:-auth_role} WITH LOGIN PASSWORD '${AUTH_DB_PASSWORD:-auth_example_password}';
    END IF;
  END
  \$\$;
  ALTER SCHEMA ${AUTH_DB_SCHEMA:-auth_db} OWNER TO ${AUTH_DB_USER:-auth_role};
  GRANT USAGE, CREATE ON SCHEMA ${AUTH_DB_SCHEMA:-auth_db} TO ${AUTH_DB_USER:-auth_role};
  GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA ${AUTH_DB_SCHEMA:-auth_db} TO ${AUTH_DB_USER:-auth_role};
  GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA ${AUTH_DB_SCHEMA:-auth_db} TO ${AUTH_DB_USER:-auth_role};
  ALTER ROLE ${AUTH_DB_USER:-auth_role} SET search_path TO ${AUTH_DB_SCHEMA:-auth_db};

  -- 2. Profile Service
  CREATE SCHEMA IF NOT EXISTS ${PROFILE_DB_SCHEMA:-profile_db};
  DO \$\$
  BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${PROFILE_DB_USER:-profile_role}') THEN
      CREATE ROLE ${PROFILE_DB_USER:-profile_role} WITH LOGIN PASSWORD '${PROFILE_DB_PASSWORD:-profile_example_password}';
    END IF;
  END
  \$\$;
  ALTER SCHEMA ${PROFILE_DB_SCHEMA:-profile_db} OWNER TO ${PROFILE_DB_USER:-profile_role};
  GRANT USAGE, CREATE ON SCHEMA ${PROFILE_DB_SCHEMA:-profile_db} TO ${PROFILE_DB_USER:-profile_role};
  GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA ${PROFILE_DB_SCHEMA:-profile_db} TO ${PROFILE_DB_USER:-profile_role};
  GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA ${PROFILE_DB_SCHEMA:-profile_db} TO ${PROFILE_DB_USER:-profile_role};
  ALTER ROLE ${PROFILE_DB_USER:-profile_role} SET search_path TO ${PROFILE_DB_SCHEMA:-profile_db};

  -- 3. Catalog Service
  CREATE SCHEMA IF NOT EXISTS ${CATALOG_DB_SCHEMA:-catalog_db};
  DO \$\$
  BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${CATALOG_DB_USER:-catalog_role}') THEN
      CREATE ROLE ${CATALOG_DB_USER:-catalog_role} WITH LOGIN PASSWORD '${CATALOG_DB_PASSWORD:-catalog_example_password}';
    END IF;
  END
  \$\$;
  ALTER SCHEMA ${CATALOG_DB_SCHEMA:-catalog_db} OWNER TO ${CATALOG_DB_USER:-catalog_role};
  GRANT USAGE, CREATE ON SCHEMA ${CATALOG_DB_SCHEMA:-catalog_db} TO ${CATALOG_DB_USER:-catalog_role};
  GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA ${CATALOG_DB_SCHEMA:-catalog_db} TO ${CATALOG_DB_USER:-catalog_role};
  GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA ${CATALOG_DB_SCHEMA:-catalog_db} TO ${CATALOG_DB_USER:-catalog_role};
  ALTER ROLE ${CATALOG_DB_USER:-catalog_role} SET search_path TO ${CATALOG_DB_SCHEMA:-catalog_db};

  -- 4. Scheduling Service
  CREATE SCHEMA IF NOT EXISTS ${SCHEDULING_DB_SCHEMA:-scheduling_db};
  DO \$\$
  BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${SCHEDULING_DB_USER:-scheduling_role}') THEN
      CREATE ROLE ${SCHEDULING_DB_USER:-scheduling_role} WITH LOGIN PASSWORD '${SCHEDULING_DB_PASSWORD:-scheduling_example_password}';
    END IF;
  END
  \$\$;
  ALTER SCHEMA ${SCHEDULING_DB_SCHEMA:-scheduling_db} OWNER TO ${SCHEDULING_DB_USER:-scheduling_role};
  GRANT USAGE, CREATE ON SCHEMA ${SCHEDULING_DB_SCHEMA:-scheduling_db} TO ${SCHEDULING_DB_USER:-scheduling_role};
  GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA ${SCHEDULING_DB_SCHEMA:-scheduling_db} TO ${SCHEDULING_DB_USER:-scheduling_role};
  GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA ${SCHEDULING_DB_SCHEMA:-scheduling_db} TO ${SCHEDULING_DB_USER:-scheduling_role};
  ALTER ROLE ${SCHEDULING_DB_USER:-scheduling_role} SET search_path TO ${SCHEDULING_DB_SCHEMA:-scheduling_db};

  -- 5. Payment Service
  CREATE SCHEMA IF NOT EXISTS ${PAYMENT_DB_SCHEMA:-payment_db};
  DO \$\$
  BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${PAYMENT_DB_USER:-payment_role}') THEN
      CREATE ROLE ${PAYMENT_DB_USER:-payment_role} WITH LOGIN PASSWORD '${PAYMENT_DB_PASSWORD:-payment_example_password}';
    END IF;
  END
  \$\$;
  ALTER SCHEMA ${PAYMENT_DB_SCHEMA:-payment_db} OWNER TO ${PAYMENT_DB_USER:-payment_role};
  GRANT USAGE, CREATE ON SCHEMA ${PAYMENT_DB_SCHEMA:-payment_db} TO ${PAYMENT_DB_USER:-payment_role};
  GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA ${PAYMENT_DB_SCHEMA:-payment_db} TO ${PAYMENT_DB_USER:-payment_role};
  GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA ${PAYMENT_DB_SCHEMA:-payment_db} TO ${PAYMENT_DB_USER:-payment_role};
  ALTER ROLE ${PAYMENT_DB_USER:-payment_role} SET search_path TO ${PAYMENT_DB_SCHEMA:-payment_db};

  -- 6. Notification Service
  CREATE SCHEMA IF NOT EXISTS ${NOTIFICATION_DB_SCHEMA:-notification_db};
  DO \$\$
  BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${NOTIFICATION_DB_USER:-notification_role}') THEN
      CREATE ROLE ${NOTIFICATION_DB_USER:-notification_role} WITH LOGIN PASSWORD '${NOTIFICATION_DB_PASSWORD:-notification_example_password}';
    END IF;
  END
  \$\$;
  ALTER SCHEMA ${NOTIFICATION_DB_SCHEMA:-notification_db} OWNER TO ${NOTIFICATION_DB_USER:-notification_role};
  GRANT USAGE, CREATE ON SCHEMA ${NOTIFICATION_DB_SCHEMA:-notification_db} TO ${NOTIFICATION_DB_USER:-notification_role};
  GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA ${NOTIFICATION_DB_SCHEMA:-notification_db} TO ${NOTIFICATION_DB_USER:-notification_role};
  GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA ${NOTIFICATION_DB_SCHEMA:-notification_db} TO ${NOTIFICATION_DB_USER:-notification_role};
  ALTER ROLE ${NOTIFICATION_DB_USER:-notification_role} SET search_path TO ${NOTIFICATION_DB_SCHEMA:-notification_db};

  -- 7. Booking Process Service
  CREATE SCHEMA IF NOT EXISTS ${BOOKING_DB_SCHEMA:-booking_db};
  DO \$\$
  BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${BOOKING_DB_USER:-booking_role}') THEN
      CREATE ROLE ${BOOKING_DB_USER:-booking_role} WITH LOGIN PASSWORD '${BOOKING_DB_PASSWORD:-booking_example_password}';
    END IF;
  END
  \$\$;
  ALTER SCHEMA ${BOOKING_DB_SCHEMA:-booking_db} OWNER TO ${BOOKING_DB_USER:-booking_role};
  GRANT USAGE, CREATE ON SCHEMA ${BOOKING_DB_SCHEMA:-booking_db} TO ${BOOKING_DB_USER:-booking_role};
  GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA ${BOOKING_DB_SCHEMA:-booking_db} TO ${BOOKING_DB_USER:-booking_role};
  GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA ${BOOKING_DB_SCHEMA:-booking_db} TO ${BOOKING_DB_USER:-booking_role};
  ALTER ROLE ${BOOKING_DB_USER:-booking_role} SET search_path TO ${BOOKING_DB_SCHEMA:-booking_db};

  -- 8. Care Record Service
  CREATE SCHEMA IF NOT EXISTS ${CARE_RECORD_DB_SCHEMA:-care_record_db};
  DO \$\$
  BEGIN
    IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${CARE_RECORD_DB_USER:-care_record_role}') THEN
      CREATE ROLE ${CARE_RECORD_DB_USER:-care_record_role} WITH LOGIN PASSWORD '${CARE_RECORD_DB_PASSWORD:-care_record_example_password}';
    END IF;
  END
  \$\$;
  ALTER SCHEMA ${CARE_RECORD_DB_SCHEMA:-care_record_db} OWNER TO ${CARE_RECORD_DB_USER:-care_record_role};
  GRANT USAGE, CREATE ON SCHEMA ${CARE_RECORD_DB_SCHEMA:-care_record_db} TO ${CARE_RECORD_DB_USER:-care_record_role};
  GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA ${CARE_RECORD_DB_SCHEMA:-care_record_db} TO ${CARE_RECORD_DB_USER:-care_record_role};
  GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA ${CARE_RECORD_DB_SCHEMA:-care_record_db} TO ${CARE_RECORD_DB_USER:-care_record_role};
  ALTER ROLE ${CARE_RECORD_DB_USER:-care_record_role} SET search_path TO ${CARE_RECORD_DB_SCHEMA:-care_record_db};
EOSQL
