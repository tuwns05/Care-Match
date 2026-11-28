import 'dotenv/config';
import { DataSource } from 'typeorm';
import { buildDataSourceOptions, SERVICE_DB_MAP } from '@app/database';

describe('PostgreSQL Database-per-Service & Per-Role Isolation Integration Test', () => {
  it('verifies all 8 databases and 8 service roles exist and each service connects to its dedicated database', async () => {
    for (const [serviceName, cfg] of Object.entries(SERVICE_DB_MAP)) {
      const expectedDatabase = process.env[cfg.databaseEnv] || cfg.defaultDatabase;
      const ds = new DataSource(buildDataSourceOptions(serviceName));
      await ds.initialize();
      try {
        const currentDbRes = await ds.query('SELECT current_database() AS database');
        expect(currentDbRes[0].database).toBe(expectedDatabase);

        const currentUserRes = await ds.query('SELECT current_user AS username');
        const expectedUser = process.env[cfg.userEnv] || cfg.defaultUser;
        expect(currentUserRes[0].username).toBe(expectedUser);
      } finally {
        await ds.destroy();
      }
    }
  });

  it('denies a service role from connecting to or querying another service database', async () => {
    const authOptions = buildDataSourceOptions('auth-service');
    const profileOptions = buildDataSourceOptions('profile-service');

    const authDs = new DataSource(authOptions);
    const profileDs = new DataSource(profileOptions);

    await authDs.initialize();
    await profileDs.initialize();

    try {
      await authDs.query(`
        CREATE TABLE IF NOT EXISTS db_isolation_probe (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          secret_value TEXT NOT NULL
        );
      `);
      await authDs.query(
        `INSERT INTO db_isolation_probe (secret_value) VALUES ('top-secret')`,
      );

      // Auth role can read its own table
      const ownRead = await authDs.query(
        `SELECT secret_value FROM db_isolation_probe LIMIT 1`,
      );
      expect(ownRead.length).toBeGreaterThan(0);

      // Profile role MUST be blocked from cross-database SQL reference
      await expect(
        profileDs.query(`SELECT * FROM ${authOptions.database}.public.db_isolation_probe`),
      ).rejects.toThrow(/cross-database references are not implemented/i);

      // Profile role MUST be denied CONNECT permission when attempting to connect directly to auth_db
      const unauthorizedDs = new DataSource({
        ...profileOptions,
        database: authOptions.database,
      });
      await expect(unauthorizedDs.initialize()).rejects.toThrow(
        /permission denied for database/i,
      );
    } finally {
      await authDs.query(`DROP TABLE IF EXISTS db_isolation_probe`);
      await authDs.destroy();
      await profileDs.destroy();
    }
  });
});
