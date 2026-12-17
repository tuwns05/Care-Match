import { HttpStatus } from '@nestjs/common';
import { AppException } from '@app/common';

const MAJOR_LABELS: Record<string, string> = {
  DOCTOR: 'Bác sĩ',
  NURSE: 'Điều dưỡng',
  THERAPIST: 'Chuyên viên vật lý trị liệu',
  CAREGIVER: 'Nhân viên chăm sóc',
};

export interface CaregiverBasicPayload {
  caregiverId?: string;
  userId?: string;
  fullName?: string | null;
  phone?: string | null;
  avatarUrl?: string | null;
  major?: string | null;
  department?: string | null;
  experienceYears?: number | null;
  ratingAvg?: number | null;
}

/** Đọc an toàn một trường chuỗi không rỗng từ object payload. */
function readString(obj: Record<string, unknown> | undefined, key: string): string | null {
  const val = obj?.[key];
  return typeof val === 'string' && val.trim() ? val.trim() : null;
}

/** Ghép chuỗi mô tả thông tin cơ bản của nhân viên nhận ca (chức danh, họ tên, kinh nghiệm, khoa, SĐT, đánh giá). */
function formatCaregiverSummary(caregiver: CaregiverBasicPayload | undefined): string {
  if (!caregiver || typeof caregiver !== 'object') {
    return 'Nhân viên chăm sóc';
  }

  const roleLabel = (caregiver.major && MAJOR_LABELS[caregiver.major.toUpperCase()]) || 'Nhân viên';
  const name = caregiver.fullName?.trim();
  const head = name ? `${roleLabel} ${name}` : roleLabel;

  const details: string[] = [];
  if (typeof caregiver.experienceYears === 'number' && caregiver.experienceYears > 0) {
    details.push(`${caregiver.experienceYears} năm kinh nghiệm`);
  }
  if (caregiver.department?.trim()) {
    details.push(`khoa ${caregiver.department.trim()}`);
  }
  if (caregiver.phone?.trim()) {
    details.push(`SĐT: ${caregiver.phone.trim()}`);
  }
  if (typeof caregiver.ratingAvg === 'number' && caregiver.ratingAvg > 0) {
    details.push(`đánh giá ${caregiver.ratingAvg.toFixed(1)}★`);
  }

  return details.length > 0 ? `${head} (${details.join(', ')})` : head;
}

/** Tự động sinh tiêu đề và nội dung tiếng Việt cho 4 sự kiện chính nếu bên gọi không truyền sẵn. */
export function buildNotificationContent(
  type: string,
  payload?: Record<string, unknown>,
  explicitTitle?: string,
  explicitBody?: string,
): { title: string; body: string } {
  const cleanTitle = explicitTitle?.trim() || '';
  const cleanBody = explicitBody?.trim() || '';
  if (cleanTitle && cleanBody) {
    return { title: cleanTitle, body: cleanBody };
  }

  const normalizedType = type.trim().toUpperCase();
  const caregiver = payload?.caregiver as CaregiverBasicPayload | undefined;
  const serviceName = readString(payload, 'serviceName') || 'chăm sóc tại nhà';
  const startTime = readString(payload, 'startTime');
  const serviceAddress = readString(payload, 'serviceAddress');
  const reason = readString(payload, 'reason');

  let defaultTitle = '';
  let defaultBody = '';

  switch (normalizedType) {
    case 'BOOKING_INVITE': {
      const parts = [`Bạn có lời mời nhận ca ${serviceName}`];
      if (startTime) parts.push(`lúc ${startTime}`);
      if (serviceAddress) parts.push(`tại ${serviceAddress}`);
      defaultTitle = 'Bạn có lời mời nhận ca mới';
      defaultBody = `${parts.join(' ')}. Vui lòng phản hồi nhận hoặc từ chối.`;
      break;
    }

    case 'BOOKING_ACCEPTED': {
      defaultTitle = 'Đã có nhân viên nhận ca chăm sóc';
      defaultBody = `${formatCaregiverSummary(caregiver)} đã nhận ca chăm sóc của bạn.`;
      break;
    }

    case 'BOOKING_REJECTED': {
      defaultTitle = 'Ca chăm sóc đã bị từ chối';
      defaultBody = reason
        ? `Nhân viên đã từ chối nhận ca (Lý do: ${reason}).`
        : 'Nhân viên đã từ chối nhận ca chăm sóc.';
      break;
    }

    case 'BOOKING_CANCELLED': {
      defaultTitle = 'Ca chăm sóc đã bị hủy';
      defaultBody = reason
        ? `Ca ${serviceName} đã bị hủy (Lý do: ${reason}).`
        : `Ca ${serviceName} đã bị hủy.`;
      break;
    }

    default: {
      if (!cleanTitle || !cleanBody) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'NOTIFICATION_CONTENT_REQUIRED',
          'Cần truyền title và body cho loại thông báo tùy chỉnh',
        );
      }
    }
  }

  return {
    title: cleanTitle || defaultTitle,
    body: cleanBody || defaultBody,
  };
}
