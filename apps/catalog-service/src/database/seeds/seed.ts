import { DataSource } from 'typeorm';

const SAMPLE_SERVICES = [
  // Nhóm Nhân viên chăm sóc (không cần CCHN)
  {
    code: 'SVC_ELDERLY_CARE',
    name: 'Chăm sóc người cao tuổi tại nhà',
    description:
      'Hỗ trợ sinh hoạt hằng ngày, ăn uống, vệ sinh cá nhân, vận động nhẹ, nhắc uống thuốc đúng giờ và trò chuyện bầu bạn cùng người cao tuổi.',
    requiredCertCode: 'NONE',
    unitPrice: 150000,
    unitType: 'HOUR',
    minDurationHours: 2,
  },
  {
    code: 'SVC_MATERNAL_BABY_CARE',
    name: 'Hỗ trợ chăm sóc mẹ & bé tại nhà',
    description:
      'Hỗ trợ mẹ sau sinh nghỉ ngơi, chuẩn bị bữa ăn lợi sữa, phụ chăm sóc, bế ru và vệ sinh sinh hoạt hằng ngày cho bé (không gồm thủ thuật y tế).',
    requiredCertCode: 'NONE',
    unitPrice: 170000,
    unitType: 'HOUR',
    minDurationHours: 2,
  },
  {
    code: 'SVC_PATIENT_COMPANION',
    name: 'Hỗ trợ sinh hoạt & trông nom người bệnh',
    description:
      'Hỗ trợ ăn uống, xoay trở, vệ sinh cá nhân, đưa đi tái khám và trông nom người bệnh tại nhà khi không cần can thiệp kỹ thuật y khoa.',
    requiredCertCode: 'NONE',
    unitPrice: 140000,
    unitType: 'HOUR',
    minDurationHours: 2,
  },

  // Nhóm Nhân viên Y tế (bắt buộc CCHN theo Luật KBCB 2023)
  {
    code: 'SVC_HOME_DOCTOR_VISIT',
    name: 'Bác sĩ thăm khám & tư vấn tại nhà',
    description:
      'Thăm khám lâm sàng, đánh giá triệu chứng, tư vấn phác đồ điều trị, kê đơn theo dõi bệnh mạn tính và chỉ định cận lâm sàng tại nhà.',
    requiredCertCode: 'CERT_DOCTOR',
    unitPrice: 350000,
    unitType: 'HOUR',
    minDurationHours: 1,
  },
  {
    code: 'SVC_HOME_NURSING',
    name: 'Điều dưỡng chăm sóc y tế tại nhà',
    description:
      'Tiêm truyền theo y lệnh bác sĩ, chăm sóc sonde dạ dày/ống thông tiểu, đo và theo dõi sát các chỉ số sinh hiệu tại nhà.',
    requiredCertCode: 'CERT_NURSING',
    unitPrice: 200000,
    unitType: 'HOUR',
    minDurationHours: 2,
  },
  {
    code: 'SVC_POST_SURGERY_CARE',
    name: 'Chăm sóc hậu phẫu & thay băng tại nhà',
    description:
      'Thay băng vô khuẩn, rửa vết mổ, cắt chỉ theo y lệnh, theo dõi dấu hiệu nhiễm trùng và hướng dẫn hồi phục sau phẫu thuật.',
    requiredCertCode: 'CERT_NURSING',
    unitPrice: 220000,
    unitType: 'HOUR',
    minDurationHours: 2,
  },
  {
    code: 'SVC_PALLIATIVE_CARE',
    name: 'Chăm sóc giảm nhẹ cho bệnh nhân nặng',
    description:
      'Chăm sóc điều dưỡng toàn diện, theo dõi giảm đau theo y lệnh, xoay trở chống loét tì đè, chăm sóc đường thở và hỗ trợ tinh thần tại nhà.',
    requiredCertCode: 'CERT_NURSING',
    unitPrice: 230000,
    unitType: 'HOUR',
    minDurationHours: 4,
  },
  {
    code: 'SVC_POST_STROKE_REHAB',
    name: 'Phục hồi chức năng & vật lý trị liệu tại nhà',
    description:
      'Tập vận động trị liệu sau tai biến/đột quỵ hoặc chấn thương chỉnh hình, hỗ trợ tập đi và phục hồi chức năng vận động tại nhà.',
    requiredCertCode: 'CERT_REHAB',
    unitPrice: 250000,
    unitType: 'HOUR',
    minDurationHours: 2,
  },
  {
    code: 'SVC_MIDWIFE_POSTPARTUM',
    name: 'Hộ sinh chăm sóc sản phụ & trẻ sơ sinh',
    description:
      'Chăm sóc vết mổ đẻ/tầng sinh môn, hướng dẫn thông tắc tia sữa, tắm bé và chăm sóc rốn trẻ sơ sinh đúng kỹ thuật y khoa.',
    requiredCertCode: 'CERT_MIDWIFE',
    unitPrice: 220000,
    unitType: 'HOUR',
    minDurationHours: 2,
  },
  {
    code: 'SVC_CLINICAL_NUTRITION',
    name: 'Tư vấn dinh dưỡng lâm sàng tại nhà',
    description:
      'Đánh giá tình trạng dinh dưỡng và xây dựng thực đơn điều trị cho người bệnh tiểu đường, suy thận, ung thư, sau phẫu thuật hoặc suy dinh dưỡng.',
    requiredCertCode: 'CERT_NUTRITION',
    unitPrice: 250000,
    unitType: 'HOUR',
    minDurationHours: 1,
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
       ON CONFLICT (code) DO UPDATE SET
         name = EXCLUDED.name,
         description = EXCLUDED.description,
         required_cert_code = EXCLUDED.required_cert_code,
         unit_price = EXCLUDED.unit_price,
         unit_type = EXCLUDED.unit_type,
         min_duration_hours = EXCLUDED.min_duration_hours,
         cancellation_policy = EXCLUDED.cancellation_policy,
         is_active = TRUE`,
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
