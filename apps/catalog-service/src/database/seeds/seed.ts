import { DataSource } from 'typeorm';

const SAMPLE_SERVICES = [
  {
    code: 'SVC_ELDERLY_CARE',
    name: 'Chăm sóc người cao tuổi tại nhà',
    description:
      'Hỗ trợ sinh hoạt hàng ngày, đo huyết áp/đường huyết, nhắc uống thuốc và theo dõi sức khỏe.',
    requiredCertCode: 'CERT_ELDERLY',
    unitPrice: 150000,
    unitType: 'HOUR',
    minDurationHours: 2,
  },
  {
    code: 'SVC_POST_STROKE_REHAB',
    name: 'Phục hồi chức năng sau tai biến / đột quỵ',
    description:
      'Tập vận động trị liệu, hỗ trợ tập đi, cải thiện chức năng vận động cho bệnh nhân sau tai biến.',
    requiredCertCode: 'CERT_REHAB',
    unitPrice: 250000,
    unitType: 'HOUR',
    minDurationHours: 2,
  },
  {
    code: 'SVC_POST_SURGERY_CARE',
    name: 'Chăm sóc hậu phẫu & thay băng tại nhà',
    description:
      'Thay băng vô khuẩn, rửa vết mổ, theo dõi dấu hiệu nhiễm trùng và chăm sóc hồi phục sau phẫu thuật.',
    requiredCertCode: 'CERT_NURSING',
    unitPrice: 220000,
    unitType: 'HOUR',
    minDurationHours: 2,
  },
  {
    code: 'SVC_HOME_NURSING',
    name: 'Điều dưỡng chăm sóc y tế tại nhà',
    description:
      'Tiêm truyền theo y lệnh bác sĩ, chăm sóc ống thông tiểu/sonde dạ dày, theo dõi sinh hiệu.',
    requiredCertCode: 'CERT_NURSING',
    unitPrice: 200000,
    unitType: 'HOUR',
    minDurationHours: 2,
  },
  {
    code: 'SVC_MATERNAL_BABY_CARE',
    name: 'Chăm sóc mẹ sau sinh và bé sơ sinh',
    description:
      'Tắm bé, vệ sinh rốn, hướng dẫn cho bé bú và hỗ trợ phục hồi sức khỏe cho mẹ sau sinh.',
    requiredCertCode: 'CERT_MATERNAL',
    unitPrice: 180000,
    unitType: 'HOUR',
    minDurationHours: 2,
  },
  {
    code: 'SVC_PALLIATIVE_CARE',
    name: 'Chăm sóc giảm nhẹ cho bệnh nhân nặng',
    description:
      'Chăm sóc toàn diện, giảm đau, xoay trở chống loét tì đè và hỗ trợ tinh thần tại nhà.',
    requiredCertCode: 'CERT_PALLIATIVE',
    unitPrice: 230000,
    unitType: 'HOUR',
    minDurationHours: 4,
  },
];

const SAMPLE_PROMOTIONS = [
  {
    code: 'WELCOME50K',
    name: 'Giảm 50.000đ cho đơn đầu tiên',
    discountType: 'FIXED',
    discountValue: 50000,
  },
  {
    code: 'CARE10PCT',
    name: 'Giảm 10% gói chăm sóc tại nhà',
    discountType: 'PERCENT',
    discountValue: 10,
  },
];

export async function seed(dataSource: DataSource): Promise<void> {
  for (const svc of SAMPLE_SERVICES) {
    await dataSource.query(
      `INSERT INTO services (code, name, description, required_cert_code, unit_price, unit_type, min_duration_hours, cancellation_policy)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
       ON CONFLICT (code) DO NOTHING`,
      [
        svc.code,
        svc.name,
        svc.description,
        svc.requiredCertCode,
        svc.unitPrice,
        svc.unitType,
        svc.minDurationHours,
        JSON.stringify({ freeCancelBeforeHours: 4, refundPercentBeforeWindow: 100 }),
      ],
    );
  }

  for (const promo of SAMPLE_PROMOTIONS) {
    await dataSource.query(
      `INSERT INTO promotions (code, name, discount_type, discount_value, is_active)
       VALUES ($1, $2, $3, $4, TRUE)
       ON CONFLICT (code) DO NOTHING`,
      [promo.code, promo.name, promo.discountType, promo.discountValue],
    );
  }

  console.log(
    `[seed:catalog-service] Seeded ${SAMPLE_SERVICES.length} services and ${SAMPLE_PROMOTIONS.length} promotions.`,
  );
}
