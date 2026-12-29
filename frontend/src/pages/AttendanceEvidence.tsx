import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import { bookingsApi, type Booking } from '../api/bookings.api';
import { formatVnd } from '../types';
import { paymentDeadline, contactDeadline, cashToCollect } from './booking-payment';
import { Countdown } from './BookingBilling';

const base = '/bookings/evidence/';
const box = 'space-y-3 rounded-xl border border-hairline bg-page p-4 text-sm';
const button =
  'rounded-lg border border-accent-border px-3 py-2 text-accent-ink disabled:opacity-50';
const input = 'w-full rounded-lg border border-hairline bg-page p-2';
const date = (iso: string) => new Date(iso).toLocaleString('vi-VN');
const message = (e: unknown) => (e instanceof Error ? e.message : 'Không thể cập nhật');
const reasons: Record<string, string> = {
  LATE: 'Đi trễ',
  CAREGIVER_NO_SHOW: 'Bỏ ca',
  CAREGIVER_CANCEL: 'Hủy ca',
  MISSED_RECONFIRM: 'Bỏ xác nhận',
};
type Decision = { approve: boolean; reason: string };
interface Incident {
  booking_id: string;
  caregiver_id: string;
  points: number;
  reason: string;
  at: string;
  appeal?: string;
  decision?: Decision;
  waived_by?: string;
}
interface Report {
  booking_id: string;
  caregiver_id: string;
  status: string;
  reason: string;
  dispute?: string;
  amount: number;
}
interface Evidence extends Report {
  calls: string[];
  image?: string;
  gps?: { lat: number; lng: number; distance: number };
  start_time: string;
  arrived_at: string;
  decision?: Decision;
}
type Reload = () => Promise<void>;
function useEvidence<T>(path: string) {
  const [value, setValue] = useState<T>();
  const [error, setError] = useState('');
  const load = useCallback(
    () =>
      apiRequest<T>(path.startsWith('/') ? path : base + path)
        .then((data) => {
          setValue(data);
          setError('');
        })
        .catch((e) => setError(message(e))),
    [path],
  );
  useEffect(() => {
    void load();
  }, [load]);
  return { value, error, load };
}

function Explanation({
  path,
  label,
  review = false,
  upload = false,
  reload,
}: {
  path: string;
  label: string;
  review?: boolean;
  upload?: boolean;
  reload?: Reload;
}) {
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  if (done) return <p role="status">Đã gửi yêu cầu.</p>;
  async function submit(data: FormData) {
    setBusy(true);
    setNotice('');
    try {
      const file = data.get('image');
      let image;
      if (file instanceof File) {
        if (file.size > 300 * 1024 || !['image/jpeg', 'image/png'].includes(file.type))
          throw new Error('Cần ảnh JPEG hoặc PNG tối đa 300 KB.');
        image = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error('Không đọc được ảnh'));
          reader.readAsDataURL(file);
        });
      }
      await apiRequest(base + path, {
        method: 'POST',
        body: {
          reason: String(data.get('reason')).trim(),
          approve: review ? data.get('decision') === 'approve' : undefined,
          image,
        },
      });
      setDone(true);
      await reload?.();
    } catch (e) {
      setNotice(message(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        void submit(new FormData(e.currentTarget));
      }}
    >
      {upload && (
        <label className="block">
          Ảnh lịch sử gọi (JPEG hoặc PNG, tối đa 300 KB)
          <input
            className={input}
            required
            type="file"
            accept="image/jpeg,image/png"
            name="image"
          />
        </label>
      )}
      <label className="block">
        {label}
        <textarea
          name="reason"
          required
          maxLength={1500}
          className={input}
          placeholder="Nhập lý do và thông tin liên quan"
        />
      </label>
      {review && (
        <select className={input} name="decision" aria-label="Quyết định" defaultValue="" required>
          <option disabled value="">
            Chọn quyết định
          </option>
          <option value="approve">Chấp nhận</option>
          <option value="reject">Từ chối</option>
        </select>
      )}
      <button className={button} disabled={busy}>
        {review ? 'Lưu quyết định' : 'Gửi'}
      </button>
      {notice && <p role="alert">{notice}</p>}
    </form>
  );
}
export function CustomerDispute({ id }: { id: string }) {
  return (
    <details className={box}>
      <summary>Khiếu nại phí vắng mặt</summary>
      <Explanation path={id + '/dispute'} label="Giải trình của khách hàng" />
    </details>
  );
}

export function StaffPayment({
  booking,
  now,
  reload,
}: {
  booking: Booking;
  now: number;
  reload: Reload;
}) {
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  if (!booking.billing) return null;
  if (booking.paymentProvider === 'CASH')
    return (
      <div className={box}>
        <p>Dự kiến thu sau ca · {formatVnd(cashToCollect(booking))}</p>
        {booking.status === 'ARRIVED' && booking.arrivedAt && (
          <ContactLog booking={booking} now={now} reload={reload} />
        )}
      </div>
    );
  if (booking.billing.stage !== 'DEPOSIT' || booking.status !== 'ARRIVED' || !booking.arrivedAt)
    return null;
  const until = paymentDeadline(booking);
  return (
    <div className={box}>
      <p>
        Chờ thanh toán · Chưa tính giờ làm · <Countdown until={until} />
      </p>
      {booking.billing.reportedAt ? (
        <p>Đã báo quản trị viên.</p>
      ) : (
        now >= until && (
          <button
            className={button}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await bookingsApi.billing(booking.id, 'report');
                setNotice('Đã báo quản trị viên.');
                await reload();
              } catch (e) {
                setNotice(message(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            Báo quá hạn thanh toán
          </button>
        )
      )}
      {notice && <p role="status">{notice}</p>}
    </div>
  );
}

function ContactLog({ booking, now, reload }: { booking: Booking; now: number; reload: Reload }) {
  const { value, error, load } = useEvidence<Evidence>(booking.id + '/status');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  if (!value) return <p>{error || 'Đang tải lịch sử gọi…'}</p>;
  if (
    booking.attendance?.evidencePending ||
    (value.status === 'PENDING' && !value.decision && booking.attendance?.evidencePending !== false)
  )
    return <p>Chờ quản trị viên duyệt báo cáo.</p>;
  if (value.decision) return <p>Quyết định · {value.decision.reason}</p>;
  const calls = value.calls;
  const due = contactDeadline(booking, calls);
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open) void load();
      }}
    >
      <summary className="cursor-pointer">Khách vắng mặt · Đã gọi {calls.length}/3 lần</summary>
      <p>
        Gọi khi đến giờ hẹn và đã xác nhận GPS. Gọi lại mỗi 5 phút, chờ thêm 5 phút sau lần cuối
        trước khi gửi báo cáo.
      </p>
      <p>{calls.map(date).join(' · ')}</p>
      {due > now ? (
        <p>
          Bước tiếp theo sau <Countdown until={due} />
        </p>
      ) : calls.length < 3 ? (
        <button
          className={button}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setNotice('');
            try {
              await apiRequest(base + booking.id + '/contact', { method: 'POST', body: {} });
              await load();
            } catch (e) {
              setNotice(message(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          Xác nhận đã gọi lần {calls.length + 1}
        </button>
      ) : (
        <Explanation
          label="Báo khách vắng mặt"
          upload
          path={booking.id + '/report'}
          reload={async () => {
            await load();
            await reload();
          }}
        />
      )}
      {(notice || error) && <p role="alert">{notice || error}</p>}
    </details>
  );
}

function Review({ row, reload }: { row: Report; reload: Reload }) {
  const [open, setOpen] = useState(false);
  return (
    <details className={box} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer">
        {row.status === 'DISPUTED' ? 'Khiếu nại phí' : 'Báo vắng'} · #{row.booking_id.slice(0, 8)} ·{' '}
        {formatVnd(Number(row.amount))}
      </summary>
      {open && <Proof row={row} reload={reload} />}
    </details>
  );
}

function Proof({ row, reload }: { row: Report; reload: Reload }) {
  const { value, error } = useEvidence<Evidence>(row.booking_id + '/status');
  if (!value) return <p>{error || 'Đang tải bằng chứng…'}</p>;
  if (value.status !== row.status)
    return <p>Trạng thái đã thay đổi. Vui lòng cập nhật danh sách.</p>;
  return (
    <>
      <p>
        Nhân viên {row.caregiver_id} · {row.reason}
      </p>
      <p>
        Hẹn {date(value.start_time)} · Đến {date(value.arrived_at)} · GPS {value.gps?.lat},{' '}
        {value.gps?.lng} · Cách điểm hẹn {value.gps?.distance} m
      </p>
      <p>Lịch sử gọi · {value.calls.map(date).join(' · ')}</p>
      {value.image && (
        <img src={value.image} className="max-h-96 object-contain" alt="Ảnh lịch sử gọi" />
      )}
      {row.dispute && <p>Khách khiếu nại · {row.dispute}</p>}
      <Explanation
        review
        path={row.booking_id + '/review'}
        label={
          row.dispute
            ? 'Duyệt khiếu nại để hoàn phí và xóa nợ'
            : 'Duyệt báo cáo để tính phí vắng mặt'
        }
        reload={reload}
      />
    </>
  );
}

const fields = {
  late: 'Điểm trừ khi trễ',
  missed: 'Điểm trừ khi bỏ xác nhận nhiều lần',
  cancel: 'Điểm trừ khi hủy sát giờ',
  noShow: 'Điểm trừ khi bỏ ca',
  cleanShifts: 'Số ca liên tiếp không vi phạm',
  recovery: 'Điểm được hồi',
  minFee: 'Phí vắng mặt tối thiểu (đ)',
  maxFee: 'Phí vắng mặt tối đa (đ)',
};
type Policy = Record<keyof typeof fields, number> & { enabled: boolean };
function PolicyForm() {
  const { value, error } = useEvidence<Policy>('policy');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  if (!value) return <p>{error || 'Đang tải chính sách…'}</p>;
  return (
    <form
      className={box}
      onSubmit={async (e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const body = {
          enabled: data.has('enabled'),
          ...Object.fromEntries(Object.keys(fields).map((k) => [k, Number(data.get(k))])),
        };
        setBusy(true);
        try {
          await apiRequest(base + 'policy', { method: 'POST', body });
          setNotice('Đã lưu chính sách.');
        } catch (e) {
          setNotice(message(e));
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2 className="font-medium">Uy tín và phí vắng mặt</h2>
      <label>
        <input type="checkbox" defaultChecked={value.enabled} name="enabled" /> Áp dụng chính sách
        điểm uy tín mới
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        {(Object.keys(fields) as (keyof typeof fields)[]).map((key) => (
          <label key={key}>
            {fields[key]}
            <input
              className={input}
              type="number"
              name={key}
              min="1"
              max={key.endsWith('Fee') ? 100000000 : 100}
              required
              defaultValue={value[key]}
            />
          </label>
        ))}
      </div>
      <button className={button} disabled={busy}>
        Lưu chính sách
      </button>
      {notice && <p role="status">{notice}</p>}
    </form>
  );
}
function Reports() {
  const { value, error, load } = useEvidence<Report[]>('pending');
  return (
    <div className={box}>
      <button className={button} onClick={load}>
        Cập nhật báo cáo vắng mặt ({value?.length ?? 0})
      </button>
      {error && <p role="alert">{error}</p>}
      {value?.map((row) => (
        <Review key={row.booking_id + row.status} row={row} reload={load} />
      ))}
    </div>
  );
}
export function Incidents({ admin = false }: { admin?: boolean }) {
  const [now, setNow] = useState(Date.now);
  const { value, error, load } = useEvidence<Incident[]>(admin ? 'appeals' : 'mine');
  return (
    <details className={box} onToggle={() => setNow(Date.now())}>
      <summary className="cursor-pointer">
        {admin ? 'Khiếu nại điểm chờ duyệt' : 'Lịch sử vi phạm và khiếu nại'} ({value?.length ?? 0})
      </summary>
      <button className={button} onClick={load}>
        Cập nhật
      </button>
      {error && <p role="alert">{error}</p>}
      {value?.map((row) => {
        const id = row.booking_id;
        const deadline = Date.parse(row.at) + 48 * 3600000;
        return (
          <div className="space-y-2 border-t border-hairline pt-2" key={id + row.caregiver_id}>
            <p>
              #{id.slice(0, 8)} · {date(row.at)} · {reasons[row.reason] ?? row.reason} ·{' '}
              {row.waived_by ? 'Đã miễn' : row.points ? '−' + row.points + ' điểm' : 'Cảnh báo'}
            </p>
            {admin && <p>Nhân viên {row.caregiver_id}</p>}
            {row.appeal && <p>Khiếu nại · {row.appeal}</p>}
            {row.decision && (
              <p>
                {row.decision.approve ? 'Đã duyệt' : 'Từ chối'} · {row.decision.reason}
              </p>
            )}
            {admin ? (
              <Explanation
                review
                label="Xét khiếu nại điểm"
                path={id + '/' + row.caregiver_id + '/decision'}
                reload={load}
              />
            ) : (
              !row.waived_by &&
              !row.appeal &&
              deadline >= now && (
                <Explanation
                  label={'Khiếu nại trước ' + new Date(deadline).toLocaleString('vi-VN')}
                  path={id + '/appeal'}
                  reload={load}
                />
              )
            )}
          </div>
        );
      })}
    </details>
  );
}
function BillingReports() {
  const { value, error, load } = useEvidence<Booking[]>('/bookings/billing-reports');
  return (
    <div className={box}>
      <button className={button} onClick={load}>
        Cập nhật báo cáo quá hạn thanh toán ({value?.length ?? 0})
      </button>
      {error && <p role="alert">{error}</p>}
      {value?.map((b) => (
        <p key={b.id}>
          #{b.id} · {new Date(b.billing!.reportedAt!).toLocaleString('vi-VN')} ·{' '}
          {formatVnd(b.billing!.remaining)}
        </p>
      ))}
    </div>
  );
}
export function AdminAttendance() {
  return (
    <div className="max-w-4xl space-y-4">
      <BillingReports />
      <Reports />
      <Incidents admin />
      <PolicyForm />
    </div>
  );
}
