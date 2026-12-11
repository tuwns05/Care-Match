import * as fs from 'fs';
import * as path from 'path';
import { DataSource } from 'typeorm';
import { PostgresConnectionOptions } from 'typeorm/driver/postgres/PostgresConnectionOptions';
import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { SERVICE_NAMES } from '@app/contracts';

export interface ServiceDbEnvConfig {
  databaseEnv: string;
  defaultDatabase: string;
  userEnv: string;
  defaultUser: string;
  passwordEnv: string;
  defaultPassword: string;
}

export const SERVICE_DB_MAP: Record<string, ServiceDbEnvConfig> = {
  [SERVICE_NAMES.AUTH]: {
    databaseEnv: 'AUTH_DB_NAME',
    defaultDatabase: 'auth_db',
    userEnv: 'AUTH_DB_USER',
    defaultUser: 'auth_role',
    passwordEnv: 'AUTH_DB_PASSWORD',
    defaultPassword: 'auth_example_password',
  },
  [SERVICE_NAMES.PROFILE]: {
    databaseEnv: 'PROFILE_DB_NAME',
    defaultDatabase: 'profile_db',
    userEnv: 'PROFILE_DB_USER',
    defaultUser: 'profile_role',
    passwordEnv: 'PROFILE_DB_PASSWORD',
    defaultPassword: 'profile_example_password',
  },
  [SERVICE_NAMES.CATALOG]: {
    databaseEnv: 'CATALOG_DB_NAME',
    defaultDatabase: 'catalog_db',
    userEnv: 'CATALOG_DB_USER',
    defaultUser: 'catalog_role',
    passwordEnv: 'CATALOG_DB_PASSWORD',
    defaultPassword: 'catalog_example_password',
  },
  [SERVICE_NAMES.SCHEDULING]: {
    databaseEnv: 'SCHEDULING_DB_NAME',
    defaultDatabase: 'scheduling_db',
    userEnv: 'SCHEDULING_DB_USER',
    defaultUser: 'scheduling_role',
    passwordEnv: 'SCHEDULING_DB_PASSWORD',
    defaultPassword: 'scheduling_example_password',
  },
  [SERVICE_NAMES.PAYMENT]: {
    databaseEnv: 'PAYMENT_DB_NAME',
    defaultDatabase: 'payment_db',
    userEnv: 'PAYMENT_DB_USER',
    defaultUser: 'payment_role',
    passwordEnv: 'PAYMENT_DB_PASSWORD',
    defaultPassword: 'payment_example_password',
  },
  [SERVICE_NAMES.NOTIFICATION]: {
    databaseEnv: 'NOTIFICATION_DB_NAME',
    defaultDatabase: 'notification_db',
    userEnv: 'NOTIFICATION_DB_USER',
    defaultUser: 'notification_role',
    passwordEnv: 'NOTIFICATION_DB_PASSWORD',
    defaultPassword: 'notification_example_password',
  },
  [SERVICE_NAMES.BOOKING_PROCESS]: {
    databaseEnv: 'BOOKING_DB_NAME',
    defaultDatabase: 'booking_db',
    userEnv: 'BOOKING_DB_USER',
    defaultUser: 'booking_role',
    passwordEnv: 'BOOKING_DB_PASSWORD',
    defaultPassword: 'booking_example_password',
  },
  [SERVICE_NAMES.CARE_RECORD]: {
    databaseEnv: 'CARE_RECORD_DB_NAME',
    defaultDatabase: 'care_record_db',
    userEnv: 'CARE_RECORD_DB_USER',
    defaultUser: 'care_record_role',
    passwordEnv: 'CARE_RECORD_DB_PASSWORD',
    defaultPassword: 'care_record_example_password',
  },
  [SERVICE_NAMES.EKYC]: {
    databaseEnv: 'EKYC_DB_NAME',
    defaultDatabase: 'ekyc_db',
    userEnv: 'EKYC_DB_USER',
    defaultUser: 'ekyc_role',
    passwordEnv: 'EKYC_DB_PASSWORD',
    defaultPassword: 'ekyc_example_password',
  },
};

export function buildDataSourceOptions(
  serviceName: string,
  entities: any[] = [],
  migrations: string[] = [],
): PostgresConnectionOptions {
  const cfg = SERVICE_DB_MAP[serviceName];
  if (!cfg) {
    throw new Error(`No database configuration registered for service: ${serviceName}`);
  }

  const host = process.env.POSTGRES_HOST || '127.0.0.1';
  const port = Number(process.env.POSTGRES_PORT || 5432);
  const database = process.env[cfg.databaseEnv] || cfg.defaultDatabase;
  const username = process.env[cfg.userEnv] || cfg.defaultUser;
  const password = process.env[cfg.passwordEnv] || cfg.defaultPassword;

  return {
    type: 'postgres',
    host,
    port,
    database,
    username,
    password,
    entities,
    migrations,
    migrationsTableName: 'typeorm_migrations',
    synchronize: false,
    logging: false,
  };
}

export function buildTypeOrmModuleOptions(
  serviceName: string,
  entities: any[] = [],
): TypeOrmModuleOptions {
  return {
    ...buildDataSourceOptions(serviceName, entities),
    autoLoadEntities: true,
    retryAttempts: 2,
    retryDelay: 1000,
  };
}

export async function runServiceMigrations(serviceName: string): Promise<void> {
  const migrationsGlob = path.join(
    process.cwd(),
    'apps',
    serviceName,
    'src',
    'database',
    'migrations',
    '*{.ts,.js}',
  );
  const options = buildDataSourceOptions(serviceName, [], [migrationsGlob]);
  const dataSource = new DataSource(options);
  await dataSource.initialize();
  try {
    const executed = await dataSource.runMigrations();
    console.log(
      `[database] Service "${serviceName}" (${options.database}): executed ${executed.length} migration(s).`,
    );
  } finally {
    await dataSource.destroy();
  }
}

export async function runServiceSeeds(serviceName: string): Promise<void> {
  const seedPath = path.join(
    process.cwd(),
    'apps',
    serviceName,
    'src',
    'database',
    'seeds',
    'seed.ts',
  );
  if (!fs.existsSync(seedPath)) {
    console.log(`[database] Service "${serviceName}": no seed.ts found, skipping.`);
    return;
  }

  const seedModule = await import(seedPath);
  if (typeof seedModule.seed !== 'function') {
    throw new Error(`Seed file "${seedPath}" must export an async seed(dataSource) function.`);
  }

  const options = buildDataSourceOptions(serviceName);
  const dataSource = new DataSource(options);
  await dataSource.initialize();
  try {
    await seedModule.seed(dataSource);
  } finally {
    await dataSource.destroy();
  }
}
