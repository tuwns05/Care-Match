import { useFaceLiveness, type Challenge } from '../hooks/useFaceLiveness';
export function FaceScan({
  scan,
  onDone,
  onCancel,
}: {
  scan: Challenge;
  onDone: (images: string[]) => void;
  onCancel: () => void;
}) {
  const { video, hint, count, error } = useFaceLiveness(scan, onDone, onCancel);
  return (
    <div className="mx-auto max-w-sm space-y-3 text-center">
      <p className="text-sm">
        {scan.first === 'passive'
          ? 'Nhìn thẳng, hệ thống sẽ tự chụp.'
          : 'Xác minh nâng cao · Làm theo hướng dẫn trên màn hình.'}
      </p>
      <div className="relative overflow-hidden rounded-2xl bg-black">
        <video
          className="max-h-80 w-full -scale-x-100 object-contain"
          autoPlay
          playsInline
          muted
          ref={video}
        />
        <div
          aria-hidden
          className="absolute inset-x-[24%] inset-y-[9%] rounded-[50%] border-2 border-white/80 shadow-[0_0_0_500px_rgba(0,0,0,0.3)]"
        />
      </div>
      <div className="flex gap-1" aria-hidden>
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className={'h-1 flex-1 rounded-full ' + (i < count ? 'bg-accent' : 'bg-hairline')}
          />
        ))}
      </div>
      <p role="status" className={error ? 'text-status-err' : 'font-medium'}>
        {error || hint}
      </p>
      <button
        type="button"
        className="rounded-lg border border-hairline-strong px-4 py-2"
        onClick={onCancel}
      >
        Hủy
      </button>
    </div>
  );
}
