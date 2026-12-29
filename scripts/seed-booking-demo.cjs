// Development only. Run from the repository root with the Care-Match Postgres container running.
require('dotenv/config');
require('ts-node/register/transpile-only');
require('tsconfig-paths/register');
const { execFileSync } = require('node:child_process');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const { DataSource } = require('typeorm');
const { buildDataSourceOptions } = require('../libs/database/src');
const {
  Preferences,
} = require('../apps/booking-process-service/src/modules/bookings/dispatch.policy');

const staff = [
  ['An', 'CAREGIVER', 'Trung tâm Pleiku', 13.984, 108.001, true],
  ['Bình', 'CAREGIVER', 'Trung tâm Pleiku', 13.986, 108.004, false],
  ['Chi', 'CAREGIVER', 'Pleiku phía nam', 13.961, 108.003, true],
  ['Dũng', 'CAREGIVER', 'Pleiku phía đông', 13.987, 108.055, false],
  ['Giang', 'CAREGIVER', 'Phía nam Pleiku', 13.85, 108.002, false],
  ['Hà', 'CAREGIVER', 'Phía nam Pleiku', 13.767, 108.002, true],
  ['Khánh', 'NURSE', 'Trung tâm Pleiku', 13.986, 108.003, false, 'CERT_NURSING'],
  ['Lan', 'NURSE', 'Pleiku phía tây', 13.98, 107.98, true, 'CERT_NURSING'],
  ['Minh', 'DOCTOR', 'Trung tâm Pleiku', 13.982, 108.006, false, 'CERT_DOCTOR'],
  ['Ngọc', 'THERAPIST', 'Pleiku phía nam', 13.973, 108.001, false, 'CERT_REHAB'],
];
async function main() {
  assert.equal(process.env.NODE_ENV, 'development', 'Chỉ chạy trên môi trường development');
  const binding = execFileSync('docker', ['port', 'care_platform_postgres', '5432/tcp'], {
    encoding: 'utf8',
  }).trim();
  assert.match(binding, /^127\.0\.0\.1:\d+$/);
  const port = Number(binding.split(':')[1]);
  const password = process.env.CAREMATCH_DEMO_PASSWORD;
  assert.ok(password?.length >= 12, 'Cần CAREMATCH_DEMO_PASSWORD dài ít nhất 12 ký tự');
  const pools = [];
  async function connect(service, name) {
    const config = buildDataSourceOptions(service);
    assert.equal(config.database, name);
    const db = new DataSource({ ...config, host: '127.0.0.1', port });
    await db.initialize();
    pools.push(db);
    return db;
  }
  try {
    const auth = await connect('auth-service', 'auth_db'),
      profile = await connect('profile-service', 'profile_db'),
      ekyc = await connect('ekyc-service', 'ekyc_db'),
      booking = await connect('booking-process-service', 'booking_db'),
      payment = await connect('payment-service', 'payment_db');
    let added = 0;
    const accounts = staff.map((item, i) => ({ item, n: String(i + 1).padStart(2, '0') }));
    if (process.argv.includes('--customer')) accounts.push({ n: '00' });
    for (const { item, n } of accounts) {
      const email = (item ? 'nv' + n : 'khach') + '@booking.test',
        id = 'ca12de00-0000-4000-8000-0000000000' + n;
      const role = item ? 'CAREGIVER' : 'CUSTOMER';
      const created = await auth.query(
        "INSERT INTO users(id,email,phone,password_hash,full_name,role,status) VALUES($1,$2,$3,$4,$5,$6,'ACTIVE') ON CONFLICT(id) DO NOTHING RETURNING id",
        [
          id,
          email,
          '00001200' + n,
          await bcrypt.hash(password, 10),
          item ? 'Demo ' + n + ' ' + item[0] : 'Demo Khách Booking',
          role,
        ],
      );
      added += created.length;
      const [user] = await auth.query(
        'SELECT email,role,status,password_hash FROM users WHERE id=$1',
        [id],
      );
      assert.ok(
        user.email === email &&
          user.role === role &&
          user.status === 'ACTIVE' &&
          (await bcrypt.compare(password, user.password_hash)),
        'Không ghi đè tài khoản có sẵn ' + email,
      );
      if (!item) {
        await profile.query(
          "INSERT INTO patients(id,customer_id,full_name,relationship,gender,date_of_birth) VALUES($1,$2,'Demo Người thân','Mẹ','FEMALE','1958-05-06') ON CONFLICT(id) DO NOTHING",
          [id, id],
        );
      } else {
        const [, major, address, lat, lon, auto, cert] = item;
        // Local UI fixture only. No identity documents or face data, no active work session.
        await ekyc.query(
          `INSERT INTO ekyc_verifications(user_id,id_number,full_name,date_of_birth,front_image,back_image,selfie_image,provider,status,review_reason)
           VALUES($1,$2,$3,'1990-01-01','','','','booking-demo','VERIFIED','Dữ liệu thử nghiệm nội bộ, không xác minh danh tính thật')
           ON CONFLICT(user_id) DO NOTHING`,
          [id, 'DEMO-' + n, 'Demo ' + n + ' ' + item[0]],
        );
        const department = {
          CAREGIVER: 'Chăm sóc sinh hoạt',
          NURSE: 'Điều dưỡng',
          DOCTOR: 'Đa khoa',
          THERAPIST: 'Phục hồi chức năng',
        }[major];
        await profile.query(
          `INSERT INTO caregivers(user_id,major,department,experience_years,skills_description,certificates,base_address,base_lat,base_lon,status)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'APPROVED') ON CONFLICT(user_id) DO NOTHING`,
          [
            id,
            major,
            department,
            2 + Number(n),
            'Dữ liệu thử nghiệm • ' + department,
            JSON.stringify(cert ? [{ certCode: cert, certNumber: 'DEMO-' + n }] : []),
            address + ' (điểm thử ' + n + ')',
            lat,
            lon,
          ],
        );
        await booking.query(
          'INSERT INTO dispatch_preferences(caregiver_id,settings) VALUES($1,$2) ON CONFLICT DO NOTHING',
          [id, { ...new Preferences(), auto, recurring: true, radius: 30 }],
        );
        await booking.query(
          'INSERT INTO work_sessions(caregiver_id,auto) VALUES($1,$2) ON CONFLICT DO NOTHING',
          [id, auto],
        );
      }
      await payment.query(
        'INSERT INTO wallets(user_id,balance) VALUES($1,$2) ON CONFLICT(user_id) DO NOTHING',
        [id, item ? 200000 : 3000000],
      );
    }
    console.log({ port, added, verified: accounts.length });
  } finally {
    await Promise.all(pools.map((p) => p.destroy()));
  }
}
main().catch((e) => {
  console.error(e.code || e.message);
  process.exitCode = 1;
});
