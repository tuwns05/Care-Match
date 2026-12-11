const { spawn, spawnSync } = require('child_process');
const path = require('path');

const APPS = [
  'api-gateway',
  'auth-service',
  'profile-service',
  'catalog-service',
  'scheduling-service',
  'payment-service',
  'notification-service',
  'booking-process-service',
  'care-record-service',
  'ekyc-service',
];

const mode = process.argv[2] || 'build';

if (mode === 'build') {
  for (const app of APPS) {
    console.log(`[build] Building ${app}...`);
    const nestCli = path.join(__dirname, '..', 'node_modules', '@nestjs', 'cli', 'bin', 'nest.js');
    const result = spawnSync(process.execPath, [nestCli, 'build', app], {
      stdio: 'inherit',
      cwd: path.join(__dirname, '..'),
    });
    if (result.status !== 0) {
      console.error(`[build] Failed to build ${app}`);
      process.exit(result.status || 1);
    }
  }
  console.log('[build] All 9 applications built successfully.');
} else if (mode === 'start') {
  const children = [];
  const nestCli = path.join(__dirname, '..', 'node_modules', '@nestjs', 'cli', 'bin', 'nest.js');
  for (const app of APPS) {
    console.log(`[start:all] Starting ${app}...`);
    const child = spawn(process.execPath, [nestCli, 'start', app, '--watch'], {
      stdio: 'inherit',
      cwd: path.join(__dirname, '..'),
      env: { ...process.env },
    });
    children.push(child);
  }

  const shutdown = () => {
    for (const child of children) {
      child.kill();
    }
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
} else {
  console.error(`Unknown mode: ${mode}. Use "build" or "start".`);
  process.exit(1);
}
