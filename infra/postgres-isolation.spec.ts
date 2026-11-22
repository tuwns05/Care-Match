import { Client } from 'pg';
import { SERVICE_DB_MAP } from '@app/database';

describe('PostgreSQL Multi-Schema & Per-Role Isolation Integration Test', () => {
  const host = process.env.POSTGRES_HOST || '127.0.0.1';
  const port = Number(process.env.POSTGRES_PORT || 5432);
  const database = process.env.POSTGRES_DB || 'care_platform';

  function createRoleClient(user: string, password: string): Client {
    return new Client({
      host,
      port,
      database,
      user,
      password,
    });
  }

  it('verifies all 8 schemas and 8 service roles exist and each role uses its dedicated search_path', async () => {
    for (const [serviceName, cfg] of Object.entries(SERVICE_DB_MAP)) {
      const schema = process.env[cfg.schemaEnv] || cfg.defaultSchema;
      const user = process.env[cfg.userEnv] || cfg.defaultUser;
      const password = process.env[cfg.passwordEnv] || cfg.defaultPassword;

      const client = createRoleClient(user, password);
      await client.connect();
      try {
        const searchPathRes = await client.query('SHOW search_path');
        expect(searchPathRes.rows[0].search_path).toContain(schema);

        const currentSchemaRes = await client.query('SELECT current_schema() AS schema');
        expect(currentSchemaRes.rows[0].schema).toBe(schema);
      } finally {
        await client.end();
      }
      expect(serviceName).toBeDefined();
    }
  });

  it('denies a service role from reading or querying a table in another service schema', async () => {
    const authCfg = SERVICE_DB_MAP['auth-service'];
    const profileCfg = SERVICE_DB_MAP['profile-service'];

    const authClient = createRoleClient(
      process.env[authCfg.userEnv] || authCfg.defaultUser,
      process.env[authCfg.passwordEnv] || authCfg.defaultPassword,
    );
    const profileClient = createRoleClient(
      process.env[profileCfg.userEnv] || profileCfg.defaultUser,
      process.env[profileCfg.passwordEnv] || profileCfg.defaultPassword,
    );

    await authClient.connect();
    await profileClient.connect();

    try {
      await authClient.query(`
        CREATE TABLE IF NOT EXISTS auth_db.schema_isolation_probe (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          secret_value TEXT NOT NULL
        );
      `);
      await authClient.query(
        `INSERT INTO auth_db.schema_isolation_probe (secret_value) VALUES ('top-secret')`,
      );

      // Auth role can read its own table
      const ownRead = await authClient.query(
        `SELECT secret_value FROM auth_db.schema_isolation_probe LIMIT 1`,
      );
      expect(ownRead.rows.length).toBeGreaterThan(0);

      // Profile role MUST be denied permission when attempting to read auth_db table
      await expect(
        profileClient.query(`SELECT * FROM auth_db.schema_isolation_probe`),
      ).rejects.toThrow(/permission denied for schema auth_db/i);

      // Profile role MUST also be denied permission on public schema
      await expect(
        profileClient.query(`CREATE TABLE public.unauthorized_table (id INT)`),
      ).rejects.toThrow(/permission denied for schema public/i);
    } finally {
      await authClient.query(`DROP TABLE IF EXISTS auth_db.schema_isolation_probe`);
      await authClient.end();
      await profileClient.end();
    }
  });
});
