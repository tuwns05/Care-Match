import * as bcrypt from 'bcrypt';
import { DataSource } from 'typeorm';
import { Role } from '@app/contracts';

export async function seed(dataSource: DataSource): Promise<void> {
  const email = process.env.SEED_ADMIN_EMAIL || 'admin@carematch.vn';
  const phone = process.env.SEED_ADMIN_PHONE || '0900000000';
  const password = process.env.SEED_ADMIN_PASSWORD || 'Admin@123';

  const existing = await dataSource.query(`SELECT id FROM users WHERE email = $1 LIMIT 1`, [email]);
  if (existing.length > 0) {
    console.log(`[seed:auth-service] Admin account "${email}" already exists, skipping.`);
    return;
  }

  const passwordHash = await bcrypt.hash(password, 10);
  await dataSource.query(
    `INSERT INTO users (email, phone, password_hash, full_name, role, status)
     VALUES ($1, $2, $3, $4, $5, 'ACTIVE')`,
    [email, phone, passwordHash, 'System Admin', Role.ADMIN],
  );
  console.log(`[seed:auth-service] Seeded admin account: ${email}`);
}
