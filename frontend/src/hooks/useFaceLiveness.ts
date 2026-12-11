import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import { useCallback, useEffect, useRef, useState } from 'react';

export type LivenessChallengeId =
  | 'turn_right'
  | 'turn_left'
  | 'look_up'
  | 'look_down'
  | 'move_closer';

export interface LivenessChallengeStep {
  id: LivenessChallengeId;
  label: string;
  instruction: string;
}

export const POSE_HOLD_MS = 3000;
const GRACE_GAP_MS = 300;

export const LIVENESS_SEQUENCE: LivenessChallengeStep[] = [
  { id: 'turn_right', label: 'Quay phải', instruction: 'Quay đầu sang PHẢI và giữ 3s' },
  { id: 'turn_left', label: 'Quay trái', instruction: 'Quay đầu sang TRÁI và giữ 3s' },
  { id: 'look_up', label: 'Nhìn lên', instruction: 'Ngẩng mặt NHÌN LÊN và giữ 3s' },
  { id: 'look_down', label: 'Nhìn xuống', instruction: 'Cúi mặt NHÌN XUỐNG và giữ 3s' },
  { id: 'move_closer', label: 'Lại gần', instruction: 'Đưa mặt LẠI GẦN và giữ 3s' },
];

interface FaceMetrics {
  yawRatio: number;
  pitchRatio: number;
  faceWidth: number;
  noseX: number;
  noseY: number;
}

function extractMetrics(
  landmarks: Array<{ x: number; y: number; z: number }>,
): FaceMetrics | null {
  const nose = landmarks[1];
  const rightEye = landmarks[33];
  const leftEye = landmarks[263];
  const forehead = landmarks[10];
  const chin = landmarks[152];
  const rightCheek = landmarks[234];
  const leftCheek = landmarks[454];

  if (!nose || !rightEye || !leftEye || !forehead || !chin || !rightCheek || !leftCheek) {
    return null;
  }

  const eyeMidX = (rightEye.x + leftEye.x) / 2;
  const eyeDist = Math.max(0.02, Math.abs(leftEye.x - rightEye.x));
  const faceHeight = Math.max(0.05, Math.abs(chin.y - forehead.y));
  const faceWidth = Math.abs(leftCheek.x - rightCheek.x);

  if (faceWidth < 0.13 || nose.x < 0.12 || nose.x > 0.88 || nose.y < 0.12 || nose.y > 0.88) {
    return null;
  }

  return {
    yawRatio: (nose.x - eyeMidX) / eyeDist,
    pitchRatio: (nose.y - forehead.y) / faceHeight,
    faceWidth,
    noseX: nose.x,
    noseY: nose.y,
  };
}

function isNeutralFace(m: FaceMetrics): boolean {
  return (
    Math.abs(m.yawRatio) <= 0.14 &&
    m.pitchRatio >= 0.4 &&
    m.pitchRatio <= 0.68 &&
    m.noseX >= 0.3 &&
    m.noseX <= 0.7 &&
    m.noseY >= 0.25 &&
    m.noseY <= 0.75
  );
}

function isChallengeMatched(
  challenge: LivenessChallengeId,
  m: FaceMetrics,
  baseline: FaceMetrics,
): boolean {
  switch (challenge) {
    case 'turn_right':
      return m.yawRatio - baseline.yawRatio <= -0.22 && m.yawRatio <= -0.18;
    case 'turn_left':
      return m.yawRatio - baseline.yawRatio >= 0.22 && m.yawRatio >= 0.18;
    case 'look_up':
      return m.pitchRatio - baseline.pitchRatio <= -0.07;
    case 'look_down':
      return m.pitchRatio - baseline.pitchRatio >= 0.07;
    case 'move_closer':
      return m.faceWidth >= baseline.faceWidth * 1.28 || m.faceWidth >= 0.38;
  }
}

function playTone(ctx: AudioContext, freq: number, delaySec: number, durationSec: number): void {
  const startAt = ctx.currentTime + delaySec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, startAt);

  gain.gain.setValueAtTime(0.001, startAt);
  gain.gain.exponentialRampToValueAtTime(0.22, startAt + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, startAt + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startAt);
  osc.stop(startAt + durationSec + 0.02);
}

export function useFaceLiveness() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const landmarkerRef = useRef<FaceLandmarker | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);

  const neutralSamplesRef = useRef<FaceMetrics[]>([]);
  const baselineRef = useRef<FaceMetrics | null>(null);
  const neutralSelfieRef = useRef<string | null>(null);
  const holdStartRef = useRef<number | null>(null);
  const lastMatchedAtRef = useRef<number>(0);
  const prevFrameRef = useRef<Uint8ClampedArray | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [modelStatus, setModelStatus] = useState<'idle' | 'loading' | 'ready' | 'fallback'>('idle');
  const [isCalibrating, setIsCalibrating] = useState(true);
  const [faceDetected, setFaceDetected] = useState(false);
  const [poseAligned, setPoseAligned] = useState(false);
  const [countdownSeconds, setCountdownSeconds] = useState<number | null>(null);
  const [holdProgress, setHoldProgress] = useState(0);
  const [completed, setCompleted] = useState<LivenessChallengeId[]>([]);
  const [poseSnapshots, setPoseSnapshots] = useState<Partial<Record<LivenessChallengeId, string>>>(
    {},
  );
  const [cameraError, setCameraError] = useState<string | null>(null);

  const completedRef = useRef<LivenessChallengeId[]>([]);

  useEffect(() => {
    completedRef.current = completed;
  }, [completed]);

  const playCaptureBeep = useCallback((isFinal: boolean) => {
    try {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtor();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      playTone(ctx, 880, 0, 0.14);
      if (isFinal) {
        playTone(ctx, 1175, 0.16, 0.18);
      }
    } catch {
      // Ignore audio errors when browser restricts audio output
    }
  }, []);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraActive(false);
    setFaceDetected(false);
    setPoseAligned(false);
    setCountdownSeconds(null);
    setHoldProgress(0);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
      landmarkerRef.current?.close();
      landmarkerRef.current = null;
      void audioCtxRef.current?.close().catch(() => undefined);
      audioCtxRef.current = null;
    };
  }, [stopCamera]);

  const ensureLandmarker = useCallback(async (): Promise<'ready' | 'fallback'> => {
    if (landmarkerRef.current) return 'ready';
    setModelStatus('loading');
    try {
      const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
      landmarkerRef.current = await FaceLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: '/mediapipe/face_landmarker.task' },
        runningMode: 'VIDEO',
        numFaces: 1,
      });
      setModelStatus('ready');
      return 'ready';
    } catch {
      setModelStatus('fallback');
      return 'fallback';
    }
  }, []);

  const captureSelfieDataUrl = useCallback((): string | null => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return null;
    const maxDim = 1024;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    const w = Math.max(1, Math.round(video.videoWidth * scale));
    const h = Math.max(1, Math.round(video.videoHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.88);
  }, []);

  const startDetectionLoop = useCallback(
    (mode: 'ready' | 'fallback', onAllCompleted: (selfieDataUrl: string) => void) => {
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = 120;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      let lastVideoTime = -1;

      const advanceChallenge = (challenge: LivenessChallengeId) => {
        const snapshot = captureSelfieDataUrl();
        if (snapshot) {
          setPoseSnapshots((prev) => ({ ...prev, [challenge]: snapshot }));
        }
        const next = [...completedRef.current, challenge];
        completedRef.current = next;
        setCompleted(next);
        holdStartRef.current = null;
        setPoseAligned(false);
        setCountdownSeconds(null);
        setHoldProgress(0);

        const isFinal = next.length === LIVENESS_SEQUENCE.length;
        playCaptureBeep(isFinal);

        if (isFinal) {
          const finalSelfie = neutralSelfieRef.current || snapshot || captureSelfieDataUrl();
          if (finalSelfie) {
            onAllCompleted(finalSelfie);
          }
          return true;
        }
        return false;
      };

      const tick = () => {
        const video = videoRef.current;
        if (!video || !streamRef.current) return;

        if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
          lastVideoTime = video.currentTime;
          const now = performance.now();
          const currentIdx = completedRef.current.length;

          if (currentIdx < LIVENESS_SEQUENCE.length) {
            const currentChallenge = LIVENESS_SEQUENCE[currentIdx].id;

            if (mode === 'ready' && landmarkerRef.current) {
              const res = landmarkerRef.current.detectForVideo(video, now);
              const lm = res.faceLandmarks?.[0];
              const metrics = lm ? extractMetrics(lm) : null;
              setFaceDetected(Boolean(metrics));

              if (!metrics) {
                if (holdStartRef.current !== null && now - lastMatchedAtRef.current > GRACE_GAP_MS) {
                  holdStartRef.current = null;
                  setPoseAligned(false);
                  setCountdownSeconds(null);
                  setHoldProgress(0);
                }
              } else if (!baselineRef.current) {
                if (isNeutralFace(metrics)) {
                  neutralSamplesRef.current.push(metrics);
                  if (neutralSamplesRef.current.length >= 6) {
                    const samples = neutralSamplesRef.current;
                    const count = samples.length;
                    baselineRef.current = {
                      yawRatio: samples.reduce((s, x) => s + x.yawRatio, 0) / count,
                      pitchRatio: samples.reduce((s, x) => s + x.pitchRatio, 0) / count,
                      faceWidth: samples.reduce((s, x) => s + x.faceWidth, 0) / count,
                      noseX: samples.reduce((s, x) => s + x.noseX, 0) / count,
                      noseY: samples.reduce((s, x) => s + x.noseY, 0) / count,
                    };
                    neutralSelfieRef.current = captureSelfieDataUrl();
                    setIsCalibrating(false);
                  }
                } else {
                  neutralSamplesRef.current = [];
                }
              } else if (isChallengeMatched(currentChallenge, metrics, baselineRef.current)) {
                lastMatchedAtRef.current = now;
                if (holdStartRef.current === null) {
                  holdStartRef.current = now;
                }
                const elapsed = now - holdStartRef.current;
                setPoseAligned(true);
                setCountdownSeconds(Math.max(1, Math.ceil((POSE_HOLD_MS - elapsed) / 1000)));
                setHoldProgress(Math.min(100, Math.round((elapsed / POSE_HOLD_MS) * 100)));

                if (elapsed >= POSE_HOLD_MS && advanceChallenge(currentChallenge)) {
                  return;
                }
              } else if (
                holdStartRef.current !== null &&
                now - lastMatchedAtRef.current > GRACE_GAP_MS
              ) {
                holdStartRef.current = null;
                setPoseAligned(false);
                setCountdownSeconds(null);
                setHoldProgress(0);
              }
            } else if (ctx) {
              setIsCalibrating(false);
              setFaceDetected(true);
              if (!neutralSelfieRef.current) {
                neutralSelfieRef.current = captureSelfieDataUrl();
              }
              ctx.drawImage(video, 0, 0, 160, 120);
              const frame = ctx.getImageData(0, 0, 160, 120).data;
              if (prevFrameRef.current) {
                let diffSum = 0;
                for (let i = 0; i < frame.length; i += 16) {
                  diffSum += Math.abs(frame[i] - prevFrameRef.current[i]);
                }
                const avgDiff = diffSum / (frame.length / 16);
                if (avgDiff > 4 || holdStartRef.current !== null) {
                  if (holdStartRef.current === null) {
                    holdStartRef.current = now;
                  }
                  const elapsed = now - holdStartRef.current;
                  setPoseAligned(true);
                  setCountdownSeconds(Math.max(1, Math.ceil((POSE_HOLD_MS - elapsed) / 1000)));
                  setHoldProgress(Math.min(100, Math.round((elapsed / POSE_HOLD_MS) * 100)));
                  if (elapsed >= POSE_HOLD_MS && advanceChallenge(currentChallenge)) {
                    return;
                  }
                }
              }
              prevFrameRef.current = new Uint8ClampedArray(frame);
            }
          }
        }

        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    },
    [captureSelfieDataUrl, playCaptureBeep],
  );

  const startSession = useCallback(
    async (onAllCompleted: (selfieDataUrl: string) => void) => {
      setCameraError(null);
      stopCamera();

      // Unlock Web Audio context inside the user click gesture
      try {
        const AudioCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtor) {
          if (!audioCtxRef.current) {
            audioCtxRef.current = new AudioCtor();
          }
          if (audioCtxRef.current.state === 'suspended') {
            void audioCtxRef.current.resume();
          }
        }
      } catch {
        // Ignore audio unlock error
      }

      neutralSamplesRef.current = [];
      baselineRef.current = null;
      neutralSelfieRef.current = null;
      holdStartRef.current = null;
      lastMatchedAtRef.current = 0;
      prevFrameRef.current = null;
      completedRef.current = [];
      setCompleted([]);
      setPoseSnapshots({});
      setIsCalibrating(true);
      setPoseAligned(false);
      setCountdownSeconds(null);
      setHoldProgress(0);

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Trình duyệt không hỗ trợ camera');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        });
        streamRef.current = stream;
        setCameraActive(true);
        const mode = await ensureLandmarker();
        requestAnimationFrame(() => {
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
          }
          startDetectionLoop(mode, onAllCompleted);
        });
      } catch {
        setCameraError('Không thể mở camera, vui lòng cấp quyền truy cập');
      }
    },
    [ensureLandmarker, startDetectionLoop, stopCamera],
  );

  const currentStep =
    completed.length < LIVENESS_SEQUENCE.length ? LIVENESS_SEQUENCE[completed.length] : null;

  return {
    videoRef,
    cameraActive,
    modelStatus,
    isCalibrating,
    faceDetected,
    poseAligned,
    countdownSeconds,
    holdProgress,
    completed,
    poseSnapshots,
    currentStep,
    cameraError,
    startSession,
    stopCamera,
  };
}
