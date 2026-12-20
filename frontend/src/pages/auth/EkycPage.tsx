import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  Loader2,
  LogOut,
  RotateCcw,
  ScanFace,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ekycApi } from '../../api/ekyc.api';
import { BrandMark } from '../../components/BrandMark';
import { useAuth } from '../../contexts/AuthContext';
import { LIVENESS_SEQUENCE, useFaceLiveness } from '../../hooks/useFaceLiveness';
import type { CccdOcrResult, EkycVerification } from '../../types';

type WizardStep = 1 | 2 | 3 | 4;

const WIZARD_STEPS: Array<{ step: WizardStep; title: string }> = [
  { step: 1, title: 'Mặt trước CCCD' },
  { step: 2, title: 'Mặt sau CCCD' },
  { step: 3, title: 'Quét khuôn mặt' },
  { step: 4, title: 'Kiểm tra thông tin' },
];

const INPUT_CLASS =
  'h-11 w-full rounded-[10px] border border-hairline-strong bg-surface px-3.5 text-[14px] text-ink focus:border-accent focus:bg-page disabled:opacity-70';

function compressCanvasToDataUrl(
  source: HTMLImageElement | HTMLVideoElement,
  width: number,
  height: number,
): string {
  const maxDim = 2200;
  const scale = Math.min(1, maxDim / Math.max(width, height));
  const targetW = Math.max(1, Math.round(width * scale));
  const targetH = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Trình duyệt không hỗ trợ xử lý ảnh');
  ctx.drawImage(source, 0, 0, targetW, targetH);
  return canvas.toDataURL('image/jpeg', 0.92);
}

async function fileToCompressedDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Không thể đọc tệp ảnh'));
      el.src = objectUrl;
    });
    return compressCanvasToDataUrl(img, img.naturalWidth, img.naturalHeight);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function EkycPage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [record, setRecord] = useState<EkycVerification | null>(null);
  const [loading, setLoading] = useState(true);
  const [step, setStep] = useState<WizardStep>(1);
  const [error, setError] = useState<string | null>(null);

  const [frontImage, setFrontImage] = useState('');
  const [backImage, setBackImage] = useState('');
  const [selfieImage, setSelfieImage] = useState('');
  const [completedGestures, setCompletedGestures] = useState<string[]>([]);

  const [cardCamOpen, setCardCamOpen] = useState(false);
  const cardVideoRef = useRef<HTMLVideoElement | null>(null);
  const cardStreamRef = useRef<MediaStream | null>(null);

  const liveness = useFaceLiveness();

  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrInfo, setOcrInfo] = useState<CccdOcrResult | null>(null);
  const [fullName, setFullName] = useState('');
  const [idNumber, setIdNumber] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [address, setAddress] = useState('');
  const [issueDate, setIssueDate] = useState('');
  const [issuePlace, setIssuePlace] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    ekycApi
      .getMe()
      .then((res) => {
        if (!active) return;
        setRecord(res);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Không thể tải trạng thái eKYC');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const stopCardCamera = useCallback(() => {
    if (cardStreamRef.current) {
      for (const track of cardStreamRef.current.getTracks()) {
        track.stop();
      }
      cardStreamRef.current = null;
    }
    setCardCamOpen(false);
  }, []);

  useEffect(() => () => stopCardCamera(), [stopCardCamera]);

  const handleLogout = async () => {
    stopCardCamera();
    liveness.stopCamera();
    await logout();
    navigate('/login', { replace: true });
  };

  const openCardCamera = async () => {
    setError(null);
    stopCardCamera();
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Trình duyệt không hỗ trợ camera');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      cardStreamRef.current = stream;
      setCardCamOpen(true);
      requestAnimationFrame(() => {
        if (cardVideoRef.current) {
          cardVideoRef.current.srcObject = stream;
        }
      });
    } catch {
      setError('Không thể mở camera, vui lòng cấp quyền hoặc tải ảnh lên');
    }
  };

  const captureCardPhoto = (target: 1 | 2) => {
    const video = cardVideoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setError('Camera chưa sẵn sàng');
      return;
    }
    const dataUrl = compressCanvasToDataUrl(video, video.videoWidth, video.videoHeight);
    if (target === 1) setFrontImage(dataUrl);
    else setBackImage(dataUrl);
    stopCardCamera();
  };

  const handleCardFile = async (target: 1 | 2, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    try {
      const dataUrl = await fileToCompressedDataUrl(file);
      if (target === 1) setFrontImage(dataUrl);
      else setBackImage(dataUrl);
      stopCardCamera();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xử lý tệp ảnh');
    }
  };

  const runOcrScan = useCallback(async () => {
    if (!frontImage || !backImage) return;
    setOcrLoading(true);
    setOcrInfo(null);
    setFullName('');
    setIdNumber('');
    setDateOfBirth('');
    setAddress('');
    setIssueDate('');
    setIssuePlace('');
    setError(null);
    try {
      const res = await ekycApi.ocr({ frontImage, backImage });
      setOcrInfo(res);
      setFullName(res.fullName || '');
      setIdNumber(res.idNumber || '');
      setDateOfBirth(res.dateOfBirth || '');
      setAddress(res.address || '');
      setIssueDate(res.issueDate || '');
      setIssuePlace(res.issuePlace || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể quét thông tin CCCD');
    } finally {
      setOcrLoading(false);
    }
  }, [backImage, frontImage]);

  const goToStep = (next: WizardStep) => {
    setError(null);
    stopCardCamera();
    if (step === 3 && next !== 3) {
      liveness.stopCamera();
    }
    setStep(next);
    if (next === 4) {
      void runOcrScan();
    }
  };

  const handleStartLiveness = () => {
    setError(null);
    setSelfieImage('');
    setCompletedGestures([]);
    void liveness.startSession((capturedSelfie) => {
      setSelfieImage(capturedSelfie);
      setCompletedGestures(LIVENESS_SEQUENCE.map((s) => s.id));
      liveness.stopCamera();
      setStep(4);
      void runOcrScan();
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const saved = await ekycApi.verify({
        idNumber: idNumber.trim(),
        fullName: fullName.trim(),
        dateOfBirth,
        address: address.trim(),
        issueDate,
        issuePlace: issuePlace.trim(),
        frontImage,
        backImage,
        selfieImage,
        livenessChallenges: completedGestures,
      });
      if (saved.status === 'VERIFIED') {
        navigate('/caregiver/bookings', { replace: true });
        return;
      }
      setRecord(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xác minh hồ sơ eKYC');
    } finally {
      setSubmitting(false);
    }
  };

  if (record?.status === 'VERIFIED') {
    return <Navigate to="/caregiver/bookings" replace />;
  }

  const cardPreview = step === 1 ? frontImage : backImage;

  return (
    <div className="min-h-screen bg-surface flex flex-col">
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-hairline bg-page px-4 sm:px-6">
        <BrandMark />
        <div className="flex items-center gap-3">
          {user?.email && (
            <span className="hidden text-[13px] text-ink-muted sm:inline">{user.email}</span>
          )}
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-hairline px-3 text-[13px] font-medium text-ink-secondary transition-colors hover:bg-surface hover:text-ink"
          >
            <LogOut size={15} strokeWidth={1.5} />
            <span>Đăng xuất</span>
          </button>
        </div>
      </header>

      <main className="flex-1 px-4 py-6 sm:px-6 sm:py-10">
        {loading ? (
          <p className="py-12 text-center text-[14px] text-ink-muted">Đang tải trạng thái eKYC</p>
        ) : (
          <div className="animate-page-enter mx-auto max-w-[860px] space-y-5">
            <div className="space-y-1">
              <h1 className="text-[26px] leading-[1.2] font-medium tracking-[-0.02em] text-ink">
                Xác minh danh tính (eKYC)
              </h1>
              <p className="text-[14px] text-ink-secondary">
                Hoàn tất bước xác minh CCCD và khuôn mặt để vào không gian làm việc nhân viên
              </p>
            </div>

            {/* 4-Step Progress Bar */}
            <div className="rounded-[16px] border border-hairline bg-page p-3.5 sm:p-4">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {WIZARD_STEPS.map((item) => {
                  const isDone = step > item.step;
                  const isCurrent = step === item.step;
                  return (
                    <div
                      key={item.step}
                      className={`flex items-center gap-2.5 rounded-[10px] border px-3 py-2 text-[13px] transition-colors ${
                        isCurrent
                          ? 'border-accent-border bg-accent-soft text-accent-ink font-medium'
                          : isDone
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700 font-medium'
                            : 'border-hairline bg-surface text-ink-muted'
                      }`}
                    >
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold ${
                          isCurrent
                            ? 'bg-accent text-white'
                            : isDone
                              ? 'bg-emerald-600 text-white'
                              : 'bg-page text-ink-secondary border border-hairline-strong'
                        }`}
                      >
                        {isDone ? <Check size={13} strokeWidth={2.5} /> : item.step}
                      </span>
                      <span className="truncate">{item.title}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {record?.status === 'REJECTED' && (
              <div className="flex items-start gap-3 rounded-[14px] border border-status-err/25 bg-status-err/5 p-4 text-status-err">
                <ShieldAlert size={18} strokeWidth={1.5} className="mt-0.5 shrink-0" />
                <div className="text-[13px]">
                  {record.failureReason || 'Hồ sơ chưa đạt, vui lòng thực hiện lại'}
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-[12px] border border-status-err/25 bg-status-err/5 px-4 py-3 text-[14px] text-status-err">
                {error}
              </div>
            )}

            {/* STEP 1 & STEP 2 */}
            {(step === 1 || step === 2) && (
              <div className="rounded-[16px] border border-hairline bg-page p-5 sm:p-7 space-y-5">
                <h2 className="text-[17px] font-medium text-ink">
                  {step === 1 ? 'Bước 1: CCCD mặt trước' : 'Bước 2: CCCD mặt sau'}
                </h2>

                {cardCamOpen && (
                  <div className="rounded-[14px] border border-hairline bg-surface p-4 space-y-3">
                    <video
                      ref={cardVideoRef}
                      autoPlay
                      playsInline
                      muted
                      className="w-full max-h-[340px] rounded-[10px] bg-black object-contain"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => captureCardPhoto(step)}
                        className="inline-flex h-10 items-center gap-2 rounded-[10px] bg-accent px-4 text-[14px] font-medium text-white hover:bg-accent-hover"
                      >
                        <Camera size={16} strokeWidth={1.5} />
                        <span>Chụp ảnh</span>
                      </button>
                      <button
                        type="button"
                        onClick={stopCardCamera}
                        className="inline-flex h-10 items-center rounded-[10px] border border-hairline-strong bg-page px-4 text-[13px] font-medium text-ink-secondary hover:text-ink"
                      >
                        Đóng camera
                      </button>
                    </div>
                  </div>
                )}

                {cardPreview ? (
                  <img
                    src={cardPreview}
                    alt={step === 1 ? 'CCCD mặt trước' : 'CCCD mặt sau'}
                    className="mx-auto max-h-[280px] rounded-[12px] border border-hairline object-contain bg-surface"
                  />
                ) : (
                  <div className="flex h-48 items-center justify-center rounded-[12px] border border-dashed border-hairline-strong bg-surface text-[14px] text-ink-muted">
                    Chưa có ảnh
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      onClick={openCardCamera}
                      className="inline-flex h-10 items-center gap-2 rounded-[10px] border border-hairline-strong bg-surface px-4 text-[13px] font-medium text-ink hover:bg-surface-raised"
                    >
                      <Camera size={15} strokeWidth={1.5} />
                      <span>Chụp camera</span>
                    </button>
                    <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[10px] border border-hairline-strong bg-surface px-4 text-[13px] font-medium text-ink hover:bg-surface-raised">
                      <Upload size={15} strokeWidth={1.5} />
                      <span>Tải ảnh</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        onChange={(e) => handleCardFile(step, e)}
                      />
                    </label>
                  </div>

                  <div className="flex items-center gap-2.5">
                    {step === 2 && (
                      <button
                        type="button"
                        onClick={() => goToStep(1)}
                        className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-hairline-strong bg-page px-4 text-[13px] font-medium text-ink-secondary hover:text-ink"
                      >
                        <ArrowLeft size={15} strokeWidth={1.5} />
                        <span>Quay lại</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!cardPreview}
                      onClick={() => goToStep(step === 1 ? 2 : 3)}
                      className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-accent px-5 text-[14px] font-medium text-white hover:bg-accent-hover disabled:opacity-50"
                    >
                      <span>Tiếp tục</span>
                      <ArrowRight size={15} strokeWidth={1.5} />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* STEP 3: Active Liveness */}
            {step === 3 && (
              <div className="rounded-[16px] border border-hairline bg-page p-5 sm:p-7 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-[17px] font-medium text-ink">Bước 3: Quét khuôn mặt</h2>
                  {liveness.modelStatus === 'loading' && (
                    <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-muted">
                      <Loader2 size={14} className="animate-spin" />
                      Đang nạp nhận diện...
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {LIVENESS_SEQUENCE.map((item, idx) => {
                    const isDone =
                      liveness.completed.includes(item.id) || completedGestures.includes(item.id);
                    const isCurrent =
                      liveness.cameraActive &&
                      !liveness.isCalibrating &&
                      liveness.completed.length === idx;
                    const thumb = liveness.poseSnapshots[item.id];
                    return (
                      <div
                        key={item.id}
                        className={`flex flex-col gap-1.5 rounded-[10px] border px-3 py-2 text-[12px] font-medium ${
                          isDone
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : isCurrent
                              ? 'border-accent-border bg-accent-soft text-accent-ink'
                              : 'border-hairline bg-surface text-ink-muted'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-current text-[11px]">
                            {isDone ? <Check size={11} strokeWidth={2.5} /> : idx + 1}
                          </span>
                          <span className="truncate">{item.label}</span>
                        </div>
                        {thumb && (
                          <img
                            src={thumb}
                            alt={item.label}
                            className="h-12 w-full rounded-[6px] object-cover scale-x-[-1]"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>

                {liveness.cameraError && (
                  <div className="rounded-[10px] border border-status-err/25 bg-status-err/5 px-4 py-3 text-[13px] text-status-err">
                    {liveness.cameraError}
                  </div>
                )}

                {liveness.cameraActive ? (
                  <div className="relative mx-auto max-w-[480px] overflow-hidden rounded-[16px] bg-black">
                    <video
                      ref={liveness.videoRef}
                      autoPlay
                      playsInline
                      muted
                      className="w-full scale-x-[-1] object-cover"
                    />
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <div
                        className={`h-60 w-44 rounded-full border-2 transition-colors ${
                          liveness.poseAligned
                            ? 'border-emerald-400 shadow-[0_0_0_9999px_rgba(0,0,0,0.28)]'
                            : liveness.faceDetected
                              ? 'border-amber-300'
                              : 'border-white/70'
                        }`}
                      />
                    </div>

                    {liveness.poseAligned && liveness.countdownSeconds !== null && (
                      <div className="pointer-events-none absolute top-3 right-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-600 text-[20px] font-bold text-white shadow-lg">
                        {liveness.countdownSeconds}s
                      </div>
                    )}

                    <div className="absolute inset-x-3 bottom-3 space-y-2 rounded-[10px] bg-black/75 px-4 py-2.5 text-center text-[14px] font-medium text-white">
                      <div>
                        {liveness.isCalibrating
                          ? 'Nhìn thẳng vào giữa khung hình'
                          : liveness.poseAligned && liveness.countdownSeconds !== null
                            ? `Giữ yên — chụp sau ${liveness.countdownSeconds}s`
                            : liveness.currentStep?.instruction}
                      </div>
                      {liveness.poseAligned && (
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/25">
                          <div
                            className="h-full bg-emerald-400 transition-[width] duration-100"
                            style={{ width: `${liveness.holdProgress}%` }}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                ) : selfieImage ? (
                  <div className="space-y-3 text-center">
                    <img
                      src={selfieImage}
                      alt="Ảnh chân dung"
                      className="mx-auto h-48 w-48 rounded-full border-2 border-emerald-500 object-cover"
                    />
                    <p className="text-[13px] font-medium text-emerald-700">
                      Hoàn tất quét khuôn mặt
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center rounded-[14px] border border-dashed border-hairline-strong bg-surface py-12 text-center space-y-4">
                    <ScanFace size={40} strokeWidth={1.5} className="text-accent" />
                    <button
                      type="button"
                      onClick={handleStartLiveness}
                      className="inline-flex h-11 items-center gap-2 rounded-[10px] bg-accent px-5 text-[14px] font-medium text-white hover:bg-accent-hover"
                    >
                      <Camera size={16} strokeWidth={1.5} />
                      <span>Bắt đầu quét khuôn mặt</span>
                    </button>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => goToStep(2)}
                    className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-hairline-strong bg-page px-4 text-[13px] font-medium text-ink-secondary hover:text-ink"
                  >
                    <ArrowLeft size={15} strokeWidth={1.5} />
                    <span>Quay lại</span>
                  </button>

                  {selfieImage && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleStartLiveness}
                        className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-hairline-strong bg-surface px-4 text-[13px] font-medium text-ink hover:bg-surface-raised"
                      >
                        <RotateCcw size={14} strokeWidth={1.5} />
                        <span>Quét lại</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => goToStep(4)}
                        className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-accent px-5 text-[14px] font-medium text-white hover:bg-accent-hover"
                      >
                        <span>Tiếp tục</span>
                        <ArrowRight size={15} strokeWidth={1.5} />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* STEP 4: OCR Review & Submit */}
            {step === 4 && (
              <form
                onSubmit={handleSubmit}
                className="rounded-[16px] border border-hairline bg-page p-5 sm:p-7 space-y-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-[17px] font-medium text-ink">Bước 4: Kiểm tra thông tin</h2>
                  <button
                    type="button"
                    disabled={ocrLoading}
                    onClick={() => void runOcrScan()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-hairline-strong bg-surface px-3 text-[12px] font-medium text-ink hover:bg-surface-raised disabled:opacity-60"
                  >
                    {ocrLoading ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <RotateCcw size={14} strokeWidth={1.5} />
                    )}
                    <span>{ocrLoading ? 'Đang quét...' : 'Quét lại'}</span>
                  </button>
                </div>

                {ocrInfo?.warnings && ocrInfo.warnings.length > 0 && (
                  <div className="rounded-[10px] border border-amber-200 bg-amber-50 px-4 py-2.5 text-[13px] text-amber-900">
                    {ocrInfo.warnings.join(' ')}
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="ekyc-name" className="block text-[13px] font-medium text-ink">
                      Họ và tên
                    </label>
                    <input
                      id="ekyc-name"
                      type="text"
                      required
                      minLength={2}
                      disabled={ocrLoading}
                      value={ocrLoading ? 'Đang quét...' : fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="ekyc-id" className="block text-[13px] font-medium text-ink">
                      Số CCCD
                    </label>
                    <input
                      id="ekyc-id"
                      type="text"
                      required
                      pattern="\d{12}"
                      maxLength={12}
                      disabled={ocrLoading}
                      value={ocrLoading ? 'Đang quét...' : idNumber}
                      onChange={(e) => setIdNumber(e.target.value)}
                      className={`${INPUT_CLASS} font-mono tabular-nums`}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="ekyc-dob" className="block text-[13px] font-medium text-ink">
                      Ngày sinh
                    </label>
                    <input
                      id="ekyc-dob"
                      type={ocrLoading ? 'text' : 'date'}
                      required
                      disabled={ocrLoading}
                      value={ocrLoading ? 'Đang quét...' : dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="ekyc-issue-date"
                      className="block text-[13px] font-medium text-ink"
                    >
                      Ngày cấp
                    </label>
                    <input
                      id="ekyc-issue-date"
                      type={ocrLoading ? 'text' : 'date'}
                      required
                      disabled={ocrLoading}
                      value={ocrLoading ? 'Đang quét...' : issueDate}
                      onChange={(e) => setIssueDate(e.target.value)}
                      className={`${INPUT_CLASS} font-mono`}
                    />
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <label htmlFor="ekyc-address" className="block text-[13px] font-medium text-ink">
                      Địa chỉ thường trú
                    </label>
                    <input
                      id="ekyc-address"
                      type="text"
                      required
                      minLength={3}
                      disabled={ocrLoading}
                      value={ocrLoading ? 'Đang quét...' : address}
                      onChange={(e) => setAddress(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <label
                      htmlFor="ekyc-issue-place"
                      className="block text-[13px] font-medium text-ink"
                    >
                      Nơi cấp
                    </label>
                    <input
                      id="ekyc-issue-place"
                      type="text"
                      required
                      minLength={3}
                      disabled={ocrLoading}
                      value={ocrLoading ? 'Đang quét...' : issuePlace}
                      onChange={(e) => setIssuePlace(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
                  <button
                    type="button"
                    onClick={() => goToStep(3)}
                    className="inline-flex h-11 items-center gap-1.5 rounded-[10px] border border-hairline-strong bg-page px-4 text-[13px] font-medium text-ink-secondary hover:text-ink"
                  >
                    <ArrowLeft size={15} strokeWidth={1.5} />
                    <span>Quay lại</span>
                  </button>

                  <button
                    type="submit"
                    disabled={submitting || ocrLoading}
                    className="inline-flex h-11 items-center gap-2 rounded-[10px] bg-accent px-6 text-[14px] font-medium text-white transition-colors duration-150 hover:bg-accent-hover disabled:opacity-60"
                  >
                    <CheckCircle2 size={16} strokeWidth={1.75} />
                    <span>{submitting ? 'Đang xác minh...' : 'Xác minh ngay'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
