const { execFileSync } = require('node:child_process');
const { readFileSync, existsSync } = require('node:fs');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const cwd = path.resolve(__dirname, '..');
const project = 'cm8-' + randomUUID();
const env = {
  ...process.env,
  POSTGRES_HOST: '127.0.0.1',
  POSTGRES_PORT: '55439',
  REDIS_URL: 'redis://127.0.0.1:56389',
  QDRANT_URL: 'http://127.0.0.1:56339',
  MATCHING_MODE: 'simple',
  EMBEDDING_URL: 'http://127.0.0.1:58089',
  BOOKING_TEST_PROJECT: project,
};
const options = { cwd, env, stdio: 'inherit' };
const args = ['compose', '-p', project, '--project-directory', 'infra'];
if (existsSync(path.join(cwd, '.env'))) args.push('--env-file', '.env');
// Reuse only the infrastructure definitions. Never reuse the application's containers or volumes.
const source = readFileSync(path.join(cwd, 'infra/docker-compose.yml'), 'utf8');
const spec = source
  .replaceAll('care_platform_', project + '_')
  .replace('127.0.0.1:6379:', '127.0.0.1:56389:')
  .replace('127.0.0.1:6333:', '127.0.0.1:56339:')
  .replaceAll('restart: unless-stopped', 'restart: "no"');
function compose(...action) {
  execFileSync('docker', [...args, '-f', '-', ...action], {
    ...options,
    input: spec,
    stdio: ['pipe', 'inherit', 'inherit'],
  });
}
function node(...params) {
  execFileSync(process.execPath, params, options);
}
try {
  compose('up', '-d', '--wait', 'postgres', 'redis', 'qdrant');
  for (const [service, port, mapped] of [
    ['postgres', 5432, 55439],
    ['redis', 6379, 56389],
    ['qdrant', 6333, 56339],
  ]) {
    const endpoint = execFileSync('docker', ['port', project + '_' + service, String(port)], {
      encoding: 'utf8',
    }).trim();
    if (endpoint !== '127.0.0.1:' + mapped) throw Error('Unexpected Docker port for ' + service);
  }
  node('scripts/db-runner.js', 'migrate', 'all');
  node('node_modules/jest/bin/jest.js', '--runInBand');
  node('scripts/booking-flow.cjs');
} finally {
  compose('down', '--volumes');
}
