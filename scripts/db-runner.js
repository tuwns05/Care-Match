require('dotenv/config');
require('ts-node/register');
require('tsconfig-paths/register');

const { SERVICE_DB_MAP, runServiceMigrations, runServiceSeeds } = require('../libs/database/src');

const action = process.argv[2];
const target = process.argv[3] || 'all';

const SERVICES = Object.keys(SERVICE_DB_MAP);

async function main() {
  if (!['migrate', 'seed'].includes(action)) {
    console.error('Usage: node scripts/db-runner.js <migrate|seed> [service-name|all]');
    process.exit(1);
  }

  const targets = target === 'all' ? SERVICES : [target];
  for (const svc of targets) {
    if (!SERVICE_DB_MAP[svc]) {
      console.error(`Unknown service "${svc}". Valid services: ${SERVICES.join(', ')}`);
      process.exit(1);
    }
    if (action === 'migrate') {
      await runServiceMigrations(svc);
    } else {
      await runServiceSeeds(svc);
    }
  }
}

main().catch((err) => {
  console.error('[db-runner] Error:', err);
  process.exit(1);
});
