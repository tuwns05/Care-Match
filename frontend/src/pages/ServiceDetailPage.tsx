import { ArrowLeft, Clock, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { catalogApi } from '../api/catalog.api';
import { CodeTag } from '../components/CodeTag';
import { StatusDot } from '../components/StatusDot';
import { formatVnd, UNIT_TYPE_LABELS, type CareService } from '../types';

export function ServiceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [service, setService] = useState<CareService | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let active = true;
    catalogApi
      .getServiceById(id)
      .then((res) => {
        if (active) setService(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Không tìm thấy dịch vụ');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  if (loading) {
    return <p className="py-12 text-[14px] text-ink-muted">Đang tải thông tin dịch vụ</p>;
  }

  if (error || !service) {
    return (
      <div className="space-y-4 py-8">
        <p className="text-[15px] text-status-err">{error || 'Không tìm thấy dịch vụ'}</p>
        <Link to="/" className="inline-flex items-center gap-2 text-[14px] text-accent-ink">
          <ArrowLeft size={16} strokeWidth={1.5} />
          <span>Quay lại danh mục</span>
        </Link>
      </div>
    );
  }

  const policy = service.cancellationPolicy || {};

  return (
    <div className="animate-page-enter mx-auto max-w-[840px] space-y-6">
      <Link
        to="/"
        className="inline-flex items-center gap-2 text-[14px] text-ink-secondary transition-colors duration-150 hover:text-ink"
      >
        <ArrowLeft size={16} strokeWidth={1.5} />
        <span>Danh mục dịch vụ</span>
      </Link>

      <div className="rounded-[16px] border border-hairline bg-page p-6 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-hairline pb-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <CodeTag>{service.code}</CodeTag>
              <StatusDot
                status={service.isActive ? 'APPROVED' : 'PAUSED'}
                label={service.isActive ? 'Đang cung cấp' : 'Tạm ẩn'}
              />
            </div>
            <h1 className="text-[26px] leading-[1.2] font-medium tracking-[-0.02em] text-ink sm:text-[32px]">
              {service.name}
            </h1>
          </div>

          <div className="rounded-[12px] border border-accent-border bg-accent-soft px-4 py-3 text-right">
            <div className="text-[12px] text-accent-ink">Đơn giá</div>
            <div className="mt-1 font-mono text-[22px] leading-none font-medium tabular-nums text-accent-ink">
              {formatVnd(service.unitPrice)}
              <span className="text-[13px] font-normal text-ink-secondary">
                /{UNIT_TYPE_LABELS[service.unitType] || service.unitType}
              </span>
            </div>
          </div>
        </div>

        {service.description && (
          <div className="space-y-2">
            <h2 className="text-[15px] font-medium text-ink">Phạm vi chăm sóc</h2>
            <p className="text-[15px] leading-[1.65] text-ink-secondary">{service.description}</p>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-[12px] border border-hairline bg-surface p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-[13px] text-ink-muted">
              <ShieldCheck size={16} strokeWidth={1.5} />
              <span>Chứng chỉ hành nghề yêu cầu</span>
            </div>
            <div className="pt-1">
              <CodeTag>{service.requiredCertCode}</CodeTag>
            </div>
          </div>

          <div className="rounded-[12px] border border-hairline bg-surface p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-[13px] text-ink-muted">
              <Clock size={16} strokeWidth={1.5} />
              <span>Thời lượng đặt tối thiểu</span>
            </div>
            <p className="font-mono text-[16px] font-medium tabular-nums text-ink">
              {service.minDurationHours} giờ
            </p>
          </div>
        </div>

        <div className="rounded-[12px] border border-hairline bg-surface p-4 space-y-2">
          <h2 className="text-[14px] font-medium text-ink">Chính sách hủy ca</h2>
          <p className="text-[14px] text-ink-secondary">
            {typeof policy.freeCancelBeforeHours === 'number'
              ? `Hủy miễn phí trước giờ bắt đầu tối thiểu ${policy.freeCancelBeforeHours} giờ (hoàn ${String(policy.refundPercentBeforeWindow ?? 100)}%).`
              : 'Áp dụng theo quy định hoàn hủy chung của hệ thống.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-6">
          <p className="text-[13px] text-ink-muted">
            Chọn thời gian, hồ sơ chăm sóc và mã khuyến mãi cho gói dịch vụ này
          </p>
          <Link
            to={`/booking?serviceId=${service.id}`}
            className="inline-flex h-11 items-center rounded-[10px] bg-accent px-5 text-[14px] font-medium text-white transition-colors duration-150 hover:bg-accent-hover"
          >
            Đặt lịch dịch vụ này
          </Link>
        </div>
      </div>
    </div>
  );
}
