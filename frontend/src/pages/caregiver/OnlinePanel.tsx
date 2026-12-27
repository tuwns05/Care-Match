import { useState, useEffect, useRef, useCallback } from 'react';
import { Camera, Pause, Power, Play } from 'lucide-react';
import { apiRequest, ApiError } from '../../api/client';
type Status = 'AVAILABLE' | 'STALE' | 'PAUSED' | 'OFFLINE' | 'LOCKED' | 'REVIEW';
type View = {
  status: Status;
  auto: boolean;
  expiresAt: number | null;
  lockedUntil: string | null;
  missed: number;
};
type Challenge = { challenge: string; first: 'left' | 'right' };
const labels: Record<Status, string> = {
  AVAILABLE: 'Đang Online',
  PAUSED: 'Tạm nghỉ',
  STALE: 'Chờ GPS',
  OFFLINE: 'Đang Offline',
  LOCKED: 'Tạm khóa',
  REVIEW: 'Chờ Admin xác minh',
};
const key = (id: string) => 'work-session-' + id;
const api = <T,>(path: string, body?: unknown) =>
  apiRequest<T>('/bookings/online/' + path, body ? { method: 'POST', body } : {});
const action =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-50';
const secondary =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-hairline bg-page px-3 py-2 text-sm font-medium disabled:opacity-50';
const message = (e: unknown) => (e instanceof Error ? e.message : 'Không thể kết nối máy chủ');
function position() {
  return new Promise<{ lat: number; lon: number }>((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Thiết bị không hỗ trợ GPS'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude }),
      () => reject(new Error('Chưa lấy được vị trí. Kiểm tra quyền GPS.')),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 },
    );
  });
}
export async function stopOnline(id: string) {
  const session = sessionStorage.getItem(key(id));
  if (session) {
    sessionStorage.removeItem(key(id));
    await api('control', { session, action: 'stop' }).catch(() => undefined);
  }
}
export function OnlinePanel({ id }: { id: string }) {
  const [session, setSession] = useState(() => sessionStorage.getItem(key(id)));
  const [view, setView] = useState<View>();
  const [error, warn] = useState(''),
    [busy, working] = useState(false);
  const [challenge, show] = useState<Challenge>(),
    [step, setStep] = useState(0);
  const video = useRef<HTMLVideoElement>(null),
    stream = useRef<MediaStream | null>(null);
  const frames = useRef<string[]>([]);
  const alive = useRef(false);
  const close = useCallback(() => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    frames.current = [];
    show(undefined);
    setStep(0);
  }, []);
  const remember = useCallback(
    (s: string | null) => {
      if (s) sessionStorage.setItem(key(id), s);
      else sessionStorage.removeItem(key(id));
      setSession(s);
    },
    [id],
  );
  const refresh = useCallback(async () => {
    const result = await api<View>('me');
    setView(result);
    if (['OFFLINE', 'LOCKED', 'REVIEW'].includes(result.status)) remember(null);
  }, [remember]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      stream.current?.getTracks().forEach((t) => t.stop());
      frames.current = [];
    };
  }, []);
  useEffect(() => {
    if (!challenge) return;
    const timeout = window.setTimeout(() => {
      close();
      warn('Lượt quét đã hết hạn. Hãy thử lại.');
    }, 120000);
    return () => window.clearTimeout(timeout);
  }, [challenge, close]);
  useEffect(() => {
    let cancelled = false,
      running = false;
    async function sync() {
      if (running) return;
      running = true;
      try {
        if (!session) {
          await refresh();
          return;
        }
        const point = await position();
        if (cancelled) return;
        const updated = await api<View>('ping', { session, ...point });
        if (!cancelled) {
          setView(updated);
          warn('');
        }
      } catch (e) {
        if (cancelled) return;
        if (e instanceof ApiError && e.statusCode === 409) remember(null);
        warn(message(e));
        await refresh().catch(() => undefined);
      } finally {
        running = false;
      }
    }
    void sync();
    const timer = window.setInterval(sync, session ? 15000 : 30000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [session, refresh, remember]);
  async function run(task: () => Promise<void>) {
    working(true);
    warn('');
    try {
      await task();
    } catch (e) {
      close();
      warn(message(e));
      await refresh().catch(() => undefined);
    } finally {
      working(false);
    }
  }
  async function begin() {
    if (!navigator.mediaDevices?.getUserMedia)
      throw new Error('Cần camera và kết nối HTTPS hoặc localhost.');
    const camera = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 640 } },
      audio: false,
    });
    if (!alive.current) {
      camera.getTracks().forEach((t) => t.stop());
      return;
    }
    stream.current = camera;
    const result = await api<Challenge>('challenge', {});
    if (!alive.current) return;
    show(result);
  }
  async function capture() {
    const el = video.current;
    if (!challenge || !el?.videoWidth) throw new Error('Camera chưa sẵn sàng. Hãy thử lại.');
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 480 / Math.max(el.videoWidth, el.videoHeight));
    canvas.width = Math.round(el.videoWidth * scale);
    canvas.height = Math.round(el.videoHeight * scale);
    canvas.getContext('2d')!.drawImage(el, 0, 0, canvas.width, canvas.height);
    frames.current.push(canvas.toDataURL('image/jpeg', 0.82));
    if (step < 2) {
      setStep(step + 1);
      return;
    }
    const images = frames.current;
    close();
    const point = await position();
    if (!alive.current) return;
    const result = await api<{ session: string }>('verify', {
      challenge: challenge.challenge,
      frames: images,
      ...point,
    });
    if (!alive.current) {
      await api('control', { session: result.session, action: 'stop' });
      return;
    }
    remember(result.session);
    await refresh();
  }
  async function control(next: string) {
    const result = await api<View>('control', { session, action: next });
    if (next === 'stop') remember(null);
    setView(result);
  }
  const blocked = view?.status === 'REVIEW' || view?.status === 'LOCKED';
  const active = session && view && !blocked && view.status !== 'OFFLINE';
  const prompt =
    step === 0
      ? 'Nhìn thẳng vào camera'
      : (step === 1) === (challenge?.first === 'left')
        ? 'Quay nhẹ sang trái'
        : 'Quay nhẹ sang phải';
  return (
    <section className="mb-5 rounded-xl border border-hairline bg-page p-4 text-sm text-ink">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-medium">
            <span
              className={
                'size-2 rounded-full ' +
                (active && view.status === 'AVAILABLE' ? 'bg-emerald-600' : 'bg-ink-muted')
              }
            />
            Phiên đặt ngay ·{' '}
            {view
              ? active || blocked || view.status === 'OFFLINE'
                ? labels[view.status]
                : 'Thiết bị khác đang Online'
              : 'Đang kiểm tra'}
          </h2>
          {view && view.missed >= 2 && (
            <p className="mt-1 text-ink-secondary">
              {view.missed === 2
                ? 'Đã bỏ lỡ 2 lời mời liên tiếp. Bỏ lỡ thêm một lần sẽ tự tạm nghỉ.'
                : 'Đã tạm nghỉ do bỏ lỡ 3 lời mời. Tiếp tục trong vòng 15 phút.'}
            </p>
          )}
          <p className="mt-1 text-ink-secondary">
            {active && view.expiresAt
              ? 'Xác minh lại lúc ' + new Date(view.expiresAt).toLocaleString('vi-VN')
              : view?.status === 'LOCKED' && view.lockedUntil
                ? 'Thử lại sau ' + new Date(view.lockedUntil).toLocaleTimeString('vi-VN')
                : 'Quét mặt và bật GPS để vào phiên. Lịch đặt trước vẫn hoạt động độc lập.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {view && (
            <label className="mr-2">
              <input
                type="checkbox"
                disabled={busy}
                checked={view.auto}
                onChange={(e) =>
                  void run(async () => setView(await api<View>('mode', { auto: e.target.checked })))
                }
              />{' '}
              Tự động nhận đơn ngay
            </label>
          )}
          {active ? (
            <>
              <button
                className={secondary}
                disabled={busy}
                onClick={() =>
                  void run(() => control(view.status === 'PAUSED' ? 'resume' : 'pause'))
                }
              >
                {view.status === 'PAUSED' ? (
                  <>
                    <Play size={15} />
                    Tiếp tục
                  </>
                ) : (
                  <>
                    <Pause size={15} />
                    Tạm nghỉ
                  </>
                )}
              </button>
              <button
                className={secondary}
                disabled={busy}
                onClick={() => void run(() => control('stop'))}
              >
                <Power size={15} />
                Offline
              </button>
            </>
          ) : (
            !blocked &&
            !challenge && (
              <button className={action} disabled={busy || !view} onClick={() => void run(begin)}>
                <Camera size={16} />
                {busy ? 'Đang xác minh…' : 'Quét mặt vào phiên'}
              </button>
            )
          )}
        </div>
      </div>
      {challenge && (
        <div className="mx-auto mt-4 max-w-sm space-y-3 text-center">
          <video
            className="max-h-64 w-full -scale-x-100 rounded-xl bg-black object-contain"
            ref={(el) => {
              video.current = el;
              if (el && el.srcObject !== stream.current) el.srcObject = stream.current;
            }}
            autoPlay
            muted
            playsInline
          />
          <p className="font-medium">
            {step + 1}/3 · {prompt}
          </p>
          <p className="text-xs text-ink-secondary">
            Ảnh được gửi để đối chiếu eKYC. Khi Online, vị trí được cập nhật mỗi 15 giây.
          </p>
          <div className="flex justify-center gap-3">
            <button className={secondary} onClick={close}>
              Hủy
            </button>
            <button className={action} disabled={busy} onClick={() => void run(capture)}>
              {step === 2 ? 'Chụp và xác minh' : 'Chụp'}
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-status-err">
          {error}
        </p>
      )}
    </section>
  );
}
export function SessionReviews() {
  const [items, set] = useState<{ caregiver_id: string; issued_at: string }[]>([]),
    [error, warn] = useState('');
  const load = () =>
    api<typeof items>('reviews')
      .then(set)
      .catch((e) => warn(message(e)));
  useEffect(() => {
    void load();
  }, []);
  return (
    <section className="text-sm">
      <button className={secondary} onClick={() => void load()}>
        Yêu cầu mở khóa Online ({items.length})
      </button>
      {items.map((r) => (
        <div
          key={r.caregiver_id}
          className="mt-2 flex flex-wrap items-center justify-between gap-2"
        >
          <span>
            {r.caregiver_id} · {new Date(r.issued_at).toLocaleString('vi-VN')}
          </span>
          <button
            className={secondary}
            onClick={async () => {
              if (!window.confirm('Đã đối chiếu danh tính và cho phép nhân viên quét lại?')) return;
              try {
                await api('reviews/' + r.caregiver_id + '/reset', {});
                await load();
              } catch (e) {
                warn(message(e));
              }
            }}
          >
            Cho phép quét lại
          </button>
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
