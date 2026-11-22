import 'dotenv/config';
import { DataSource } from 'typeorm';
import { buildDataSourceOptions, SERVICE_DB_MAP } from '@app/database';

describe('PostgreSQL Multi-Schema & Per-Role Isolation Integration Test', () => {
  it('verifies all 8 schemas and 8 service roles exist and each role uses its dedicated search_path', async () => {
    for (const [serviceName, cfg] of Object.entries(SERVICE_DB_MAP)) {
      const expectedSchema = process.env[cfg.schemaEnv] || cfg.defaultSchema;
      const ds = new DataSource(buildDataSourceOptions(serviceName));
      await ds.initialize();
      try {
        const searchPathRes = await ds.query('SHOW search_path');
        expect(searchPathRes[0].search_path).toContain(expectedSchema);

        const currentSchemaRes = await ds.query('SELECT current_schema() AS schema');
        expect(currentSchemaRes[0].schema).toBe(expectedSchema);
      } finally {
        await ds.destroy();
      }
    }
  });

  it('denies a service role from reading or querying a table in another service schema', async () => {
    const authDs = new DataSource(buildDataSourceOptions('auth-service'));
    const profileDs = new DataSource(buildDataSourceOptions('profile-service'));

    await authDs.initialize();
    await profileDs.initialize();

    try {
      await authDs.query(`
        CREATE TABLE IF NOT EXISTS auth_db.schema_isolation_probe (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          secret_value TEXT NOT NULL
        );
      `);
      await authDs.query(
        `INSERT INTO auth_db.schema_isolation_probe (secret_value) VALUES ('top-secret')`,
      );

      // Auth role can read its own table
      const ownRead = await authDs.query(
        `SELECT secret_value FROM auth_db.schema_isolation_probe LIMIT 1`,
      );
      expect(ownRead.length).toBeGreaterThan(0);

      // Profile role MUST be denied permission when attempting to read auth_db table
      await expect(
        profileDs.query(`SELECT * FROM auth_db.schema_isolation_probe`),
      ).rejects.toThrow(/permission denied for schema auth_db/i);

      // Profile role MUST also be denied permission on public schema
      await expect(
        profileDs.query(`CREATE TABLE public.unauthorized_table (id INT)`),
      ).rejects.toThrow(/permission denied for schema public/i);
    } finally {
      await authDs.query(`DROP TABLE IF EXISTS auth_db.schema_isolation_probe`);
      await authDs.destroy();
      await profileDs.destroy();
    }
  });
});
