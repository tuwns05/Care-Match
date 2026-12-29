// Run only on the dedicated disposable Docker stack created by scripts/test-booking-docker.cjs.
const assert = require('node:assert/strict');
const { randomUUID: uuid } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const env = process.env;
assert.match(env.BOOKING_TEST_PROJECT ?? '', /^cm8-[a-f0-9-]{36}$/);
for (const [name, port, hostPort] of [
  ['postgres', 5432, 55439],
  ['redis', 6379, 56389],
]) {
  const endpoint = execFileSync(
    'docker',
    ['port', env.BOOKING_TEST_PROJECT + '_' + name, String(port)],
    {
      encoding: 'utf8',
    },
  ).trim();
  assert.equal(endpoint, '127.0.0.1:' + hostPort);
}
Object.assign(env, {
  POSTGRES_HOST: '127.0.0.1',
  POSTGRES_PORT: '55439',
  REDIS_URL: 'redis://127.0.0.1:56389',
  MATCHING_MODE: 'simple',
  NODE_ENV: 'test',
  JWT_ACCESS_SECRET: uuid(),
  INTERNAL_API_KEY: uuid(),
});
require('dotenv/config');
require('ts-node/register/transpile-only');
require('tsconfig-paths/register');
const { NestFactory } = require('@nestjs/core');
const { DataSource } = require('typeorm');
const { JwtService } = require('@nestjs/jwt');
const { createValidationPipe } = require('@app/common');
const jwt = new JwtService({ secret: env.JWT_ACCESS_SECRET });
const apps = {};
const customer = uuid(),
  admin = uuid(),
  workers = [uuid(), uuid()],
  serviceId = uuid(),
  patientId = uuid();
const db = (name) => apps[name].get(DataSource);
const iso = (t) => new Date(t).toISOString();
async function start(name) {
  const { AppModule } = require('../apps/' + name + '/src/app.module');
  const app = await NestFactory.create(AppModule, { logger: ['error'], abortOnError: false });
  apps[name] = app;
  app.use(require('cookie-parser')());
  app.useGlobalPipes(createValidationPipe());
  await app.listen(0, '127.0.0.1');
  env[name.toUpperCase().replaceAll('-', '_') + '_URL'] = await app.getUrl();
}
async function call(user, path, body, expected) {
  const role = user === admin ? 'ADMIN' : user === customer ? 'CUSTOMER' : 'CAREGIVER';
  const token = jwt.sign({ sub: user, role }, { expiresIn: 300 });
  const res = await fetch(env.API_GATEWAY_URL + '/api/v1/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  const result = await res.json();
  if (expected ? !expected.includes(res.status) : !res.ok)
    throw Error(path + ' ' + res.status + ' ' + JSON.stringify(result).slice(0, 400));
  return result;
}
async function main() {
  for (const name of [
    'auth-service',
    'profile-service',
    'catalog-service',
    'scheduling-service',
    'payment-service',
    'notification-service',
    'care-record-service',
    'booking-process-service',
    'api-gateway',
  ])
    await start(name);
  console.log('Gateway and 8 HTTP services ready');
  const payment = db('payment-service'),
    booking = db('booking-process-service');
  const profile = db('profile-service');
  await profile.query(
    "INSERT INTO patients(id,customer_id,full_name) VALUES ($1,$2,'Test patient')",
    [patientId, customer],
  );
  await db('catalog-service').query(
    "INSERT INTO services(id,code,name,required_cert_code,unit_price) VALUES ($1,$2,'Test care','NONE',120000)",
    [serviceId, uuid()],
  );
  await payment.query('INSERT INTO wallets(user_id,balance) VALUES($1,500000)', [customer]);
  const startTime = iso(Date.now() + 86400000),
    endTime = iso(Date.parse(startTime) + 7200000);
  for (const worker of workers) {
    await profile.query(
      "INSERT INTO caregivers(user_id,major,department,experience_years,skills_description,base_address,base_lat,base_lon,rating_avg,rating_count,status) VALUES($1,'CAREGIVER','care',12,'care','test',10.77,106.7,5,100,'APPROVED')",
      [worker],
    );
    await call(worker, 'schedules', { workDate: startTime.slice(0, 10), startTime, endTime });
  }
  const input = {
    patientId,
    serviceId,
    startTime,
    endTime,
    symptomNote: 'Hỗ trợ sinh hoạt',
    serviceAddress: 'Test address',
    serviceLat: 10.77,
    serviceLon: 106.7,
    paymentProvider: 'WALLET',
  };
  // Exercise the new collection path before the existing legacy regression scenarios.
  const rules = await call(customer, 'bookings/rules');
  assert.equal(rules.enabled, true);
  const recurring = { ...input, weeks: 2, paymentProvider: 'CASH', depositProvider: 'WALLET' };
  const quote = await call(customer, 'bookings/quote', recurring);
  assert.equal(quote.initial, 48000);
  const prepaid = await call(customer, 'bookings', {
    ...recurring,
    quoteTotal: quote.total,
    quoteInitial: quote.initial,
    quoteScheduled: true,
  });
  assert.equal(prepaid.status, 'SEARCHING_CAREGIVER');
  assert.equal(prepaid.billing.stage, 'DEPOSIT');
  assert.equal(Number((await call(customer, 'wallet/me')).wallet.heldBalance), 48000);
  await call(customer, 'bookings/' + prepaid.id + '/cancel', { reason: 'Test series refund' });
  assert.equal(Number((await call(customer, 'wallet/me')).wallet.balance), 500000);
  console.log('PASS V2 series deposit, allocation and full release');
  await call(admin, 'bookings/rules', { ...rules, enabled: false });
  const order = await call(customer, 'bookings', input);
  assert.equal(order.status, 'WAITING_CAREGIVER');
  const path = 'bookings/' + order.id;
  const replies = await Promise.all(
    workers.map((worker) =>
      call(worker, path + '/invitation/respond', { accepted: true }, [201, 409]),
    ),
  );
  const confirmed = replies.filter((r) => r.status === 'CONFIRMED');
  assert.equal(confirmed.length, 1);
  const cg = confirmed[0].caregiverId;
  assert.ok(workers.includes(cg));
  assert.equal(Number((await call(customer, 'wallet/me')).wallet.heldBalance), 240000);
  console.log('PASS simultaneous acceptance, one assignment and one hold');
  await call(admin, 'bookings/template/' + serviceId, {
    fields: [{ label: 'Test', type: 'number', unit: 'm', required: true }],
  });
  await booking.query(
    "UPDATE bookings SET start_time=now()-interval '1 minute',end_time=now()+interval '119 minutes' WHERE id=$1",
    [order.id],
  );
  await call(cg, path + '/arrive', { lat: 10.77, lon: 106.7 });
  await call(cg, path + '/check-in', {});
  await call(cg, path + '/check-out', {}, [409]);
  await call(cg, path + '/decision', { action: 'request' });
  await booking.query(
    "UPDATE bookings SET start_time=now()-interval '60 minutes',checked_in_at=now()-interval '59 minutes 30 seconds',end_time=now()+interval '60 minutes' WHERE id=$1",
    [order.id],
  );
  await call(customer, path + '/decision', { action: 'approve' });
  await call(cg, path + '/check-out', {}, [409]);
  const report = { summary: 'Test report', answers: [{ value: '0', reason: '' }] };
  await call(cg, path + '/report', report);
  await call(cg, path + '/report', report);
  assert.equal((await call(customer, 'care-records?bookingId=' + order.id)).items.length, 1);
  const results = await Promise.all([
    call(cg, path + '/check-out', {}),
    call(cg, path + '/check-out', {}),
  ]);
  for (const item of results) assert.equal(Number(item.booking.totalAmount), 120000);
  const wallet = async (user) => (await call(user, 'wallet/me')).wallet;
  assert.equal((await wallet(cg)).waitingIncome, 102000);
  assert.equal(Number((await wallet(customer)).balance), 380000);
  console.log('PASS report gate, customer approval, duplicate checkout, pending income');
  await call(customer, 'wallet/claims/' + order.id, {
    reason: 'Test dispute',
    evidence: 'Test evidence',
  });
  const payout = apps['payment-service'].get(
    require('../apps/payment-service/src/modules/wallet/payout.service').PayoutService,
  );
  await payment.query(
    "UPDATE payout_windows SET release_at=now()-interval '1 second' WHERE booking_id=$1",
    [order.id],
  );
  await payout.sweep();
  assert.equal((await wallet(cg)).disputedIncome, 102000);
  const resolve = 'wallet/claims/' + order.id + '/resolve',
    decision = { decision: 'Test partial refund', refund: 60000 };
  await call(admin, resolve, decision);
  await call(admin, resolve, decision, [409]);
  await payout.sweep();
  await payout.sweep();
  assert.equal(Number((await wallet(cg)).balance), 51000);
  assert.equal(Number((await wallet(customer)).balance), 440000);
  console.log('PASS dispute freeze and one partial refund after deadline');
  const eventually = async (check) => {
    const limit = Date.now() + 23000;
    while (Date.now() < limit) {
      if (await check()) return;
      await new Promise((done) => setTimeout(done, 500));
    }
    throw Error('Timeout: ' + check.toString());
  };
  const future = new Date(Date.now() + 3 * 86400000);
  future.setUTCHours(2, 0, 0, future.getMilliseconds());
  const later = { ...input, startTime: future.toISOString(), endTime: iso(+future + 7200000) };
  const pending = await call(customer, 'bookings', later);
  assert.equal(pending.status, 'SEARCHING_CAREGIVER');
  const base = env.PAYMENT_SERVICE_URL;
  env.PAYMENT_SERVICE_URL = 'http://127.0.0.1:1';
  try {
    await call(customer, 'bookings/' + pending.id + '/cancel', { reason: 'Test payment outage' });
  } finally {
    env.PAYMENT_SERVICE_URL = base;
  }
  await eventually(async () => Number((await wallet(customer)).heldBalance) === 0);
  assert.equal(Number((await wallet(customer)).balance), 440000);
  console.log('PASS payment outage during cancellation and wallet release retry');
  const worker = workers.find((w) => w !== cg);
  await call(worker, 'bookings/preferences', {
    auto: true,
    recurring: true,
    manualFallback: true,
    notice: 0,
    from: 0,
    until: 1440,
    services: [],
    radius: 5,
  });
  const series = await call(customer, 'bookings', { ...later, paymentProvider: 'CASH', weeks: 2 });
  assert.equal(series.status, 'SEARCHING_CAREGIVER');
  await call(worker, 'schedules', {
    startTime: later.startTime,
    endTime: later.endTime,
    workDate: later.startTime.slice(0, 10),
    weeks: 2,
  });
  await eventually(
    async () =>
      (
        await booking.query(
          "SELECT id FROM bookings WHERE series_id=$1 AND status='CONFIRMED' AND caregiver_id=$2",
          [series.id, worker],
        )
      ).length === 2,
  );
  assert.equal((await wallet(worker)).committedFees, 72000);
  await call(customer, 'bookings/' + series.id + '/cancel', { reason: 'Test one date' });
  assert.equal((await wallet(worker)).committedFees, 36000);
  assert.equal((await wallet(worker)).debt, 0);
  console.log(
    'PASS BullMQ wake-up on new schedule, automatic weekly assignment and individual cancellation',
  );
  const [child] = await booking.query(
    "SELECT id FROM bookings WHERE series_id=$1 AND status='CONFIRMED'",
    [series.id],
  );
  await booking.query(
    "UPDATE bookings SET start_time=now()-interval '1 minute',end_time=now()+interval '119 minutes' WHERE id=$1",
    [child.id],
  );
  const cp = 'bookings/' + child.id;
  await call(worker, cp + '/decision', { action: 'gps', reason: 'GPS test' });
  await call(admin, cp + '/decision', { action: 'verify', reason: 'Verified' });
  await call(worker, cp + '/check-in', {});
  await call(worker, cp + '/report', report);
  await booking.query(
    "UPDATE bookings SET start_time=now()-interval '121 minutes', checked_in_at=now()-interval '121 minutes',end_time=now()-interval '1 minute' WHERE id=$1",
    [child.id],
  );
  // Simulate a crash between committing the payment and saving the booking.
  // Only this fixture is targeted. The original checkout transaction must roll back.
  const hook = 'test_' + child.id.replaceAll('-', '');
  await booking.query(`CREATE FUNCTION ${hook}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test checkout rollback'; END; $$;
 CREATE TRIGGER ${hook} BEFORE UPDATE ON bookings FOR EACH ROW WHEN (OLD.id='${child.id}' AND NEW.status='COMPLETED') EXECUTE FUNCTION ${hook}()`);
  try {
    await call(worker, cp + '/check-out', {}, [500]);
  } finally {
    await booking.query(`DROP TRIGGER ${hook} ON bookings; DROP FUNCTION ${hook}()`);
  }
  assert.equal(
    (await booking.query('SELECT status FROM bookings WHERE id=$1', [child.id]))[0].status,
    'IN_PROGRESS',
  );
  await eventually(
    async () =>
      (await booking.query('SELECT status FROM bookings WHERE id=$1', [child.id]))[0].status ===
      'COMPLETED',
  );
  assert.equal(
    (await payment.query('SELECT booking_id FROM booking_accounts WHERE booking_id=$1', [child.id]))
      .length,
    1,
  );
  console.log('PASS recovery after forced checkout rollback without duplicate debit');
  assert.equal((await wallet(worker)).committedFees, 0);
  assert.equal((await wallet(worker)).debt, 36000);
  console.log('PASS GPS admin review and cash commission after checkout');
}
main()
  .catch((err) => {
    console.error(err.stack);
    process.exitCode = 1;
  })
  .finally(async () => {
    for (const app of Object.values(apps).reverse()) await app.close();
  });
