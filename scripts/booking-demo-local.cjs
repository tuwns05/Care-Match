// Local manual tests only. No Docker builds, fake face sessions or payment callbacks.
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
require('dotenv/config');
assert.equal(process.env.NODE_ENV, 'development');
const running = execFileSync('docker', ['ps', '--format', '{{.Names}}'], { encoding: 'utf8' });
if (/^care_platform_(api_gateway|booking_process_service)\r?$/m.test(running)) {
  console.error('Backend Docker đang chạy. Không mở thêm backend demo trên cùng cổng và hàng đợi.');
  process.exit(1);
}
const binding = execFileSync('docker', ['port', 'care_platform_postgres', '5432/tcp'], {
  encoding: 'utf8',
}).trim();
assert.match(binding, /^127\.0\.0\.1:\d+$/);
process.env.POSTGRES_PORT = binding.split(':')[1];
process.env.POSTGRES_HOST = '127.0.0.1';
process.env.MATCHING_MODE = 'simple';
process.env.LIVENESS_URL = 'http://127.0.0.1:18081';
process.env.REDIS_URL = 'redis://127.0.0.1:6379';
require('ts-node/register/transpile-only');
require('tsconfig-paths/register');
const { NestFactory } = require('@nestjs/core');
const { SERVICE_PORTS } = require('@app/contracts');
const { createValidationPipe } = require('@app/common');
const names = [
  'auth-service',
  'profile-service',
  'catalog-service',
  'scheduling-service',
  'payment-service',
  'notification-service',
  'care-record-service',
  'ekyc-service',
  'booking-process-service',
  'api-gateway',
];
async function main() {
  for (const name of names) {
    const key = name.toUpperCase().replaceAll('-', '_');
    process.env[key + '_URL'] = 'http://127.0.0.1:' + SERVICE_PORTS[name];
  }
  for (const name of names) {
    const { AppModule } = require('../apps/' + name + '/src/app.module');
    const app = await NestFactory.create(AppModule, { logger: ['error'] });
    app.use(
      require('express').json({ limit: name === 'booking-process-service' ? '1mb' : '10mb' }),
    );
    app.use(require('cookie-parser')());
    if (name === 'api-gateway')
      app.enableCors({ origin: 'http://localhost:5173', credentials: true });
    app.useGlobalPipes(createValidationPipe());
    await app.listen(SERVICE_PORTS[name], '127.0.0.1');
    console.log(name, await app.getUrl());
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
