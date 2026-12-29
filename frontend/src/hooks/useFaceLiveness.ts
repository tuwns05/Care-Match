import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import { useEffect, useRef, useState } from 'react';

interface FaceMetrics {
  yawRatio: number;
  pitchRatio: number;
  faceWidth: number;
  noseX: number;
  noseY: number;
}

function extractMetrics(landmarks: Array<{ x: number; y: number; z: number }>): FaceMetrics | null {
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

export type Challenge = { challenge: string; first: 'passive' | 'left' | 'right' };
export function useFaceLiveness(
  scan: Challenge,
  onDone: (images: string[]) => void,
  onCancel: () => void,
) {
  const video = useRef<HTMLVideoElement>(null);
  const [hint, setHint] = useState('Đang mở camera…');
  const [count, setCount] = useState(0);
  const [error, setError] = useState('');
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);
  const cancel = useRef(onCancel);
  useEffect(() => {
    cancel.current = onCancel;
  }, [onCancel]);
  useEffect(() => {
    let closed = false,
      timer = 0,
      stream: MediaStream | undefined,
      model: FaceLandmarker | undefined;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    const images: string[] = [];
    let held = 0,
      last = -1,
      baseline = 0;
    function stop() {
      if (closed) return;
      closed = true;
      window.clearTimeout(timer);
      window.clearTimeout(expiry);
      stream?.getTracks().forEach((t) => t.stop());
      model?.close();
      canvas.width = 0;
    }
    const expiry = window.setTimeout(() => {
      stop();
      setError('Lượt quét đã hết hạn. Hủy và mở lại camera.');
    }, 115000);
    function fail() {
      stop();
      setError('Không thể quét. Kiểm tra quyền camera, kết nối và thử lại.');
    }
    function tick() {
      if (closed) return;
      try {
        const el = video.current;
        timer = window.setTimeout(tick, 100);
        if (!el || el.readyState < 2 || !el.videoWidth || el.currentTime === last || !model) return;
        last = el.currentTime;
        const now = performance.now();
        const faces = model.detectForVideo(el, now).faceLandmarks;
        const m = faces.length === 1 ? extractMetrics(faces[0]) : null;
        const n = images.length;
        const straight = scan.first === 'passive' || n === 0;
        const left = (n === 1) === (scan.first === 'left');
        let warning = '';
        if (faces.length > 1) warning = 'Chỉ để một người trong khung hình';
        else if (!m || Math.abs(m.noseX - 0.5) > 0.23 || Math.abs(m.noseY - 0.5) > 0.25)
          warning = 'Đưa khuôn mặt vào giữa khung';
        else if (m.faceWidth < 0.23) warning = 'Đưa camera gần hơn';
        else if (m.faceWidth > 0.75 || faces[0][10].y < 0.03 || faces[0][152].y > 0.97)
          warning = 'Đưa camera ra xa một chút';
        else if (straight && !isNeutralFace(m)) warning = 'Nhìn thẳng vào camera';
        else if (!straight && (m.yawRatio - baseline) * (left ? 1 : -1) < 0.22)
          warning = left ? 'Quay nhẹ sang trái' : 'Quay nhẹ sang phải';
        if (warning || !m) {
          held = 0;
          setHint(warning);
          return;
        }
        const scale = Math.min(1, 480 / Math.max(el.videoWidth, el.videoHeight));
        canvas.width = Math.round(el.videoWidth * scale);
        canvas.height = Math.round(el.videoHeight * scale);
        context.drawImage(el, 0, 0, canvas.width, canvas.height);
        const patch = context.getImageData(
          Math.floor(m.noseX * canvas.width) - 12,
          Math.floor(m.noseY * canvas.height) - 12,
          24,
          24,
        ).data;
        let brightness = 0;
        for (let i = 0; i < patch.length; i += 4)
          brightness += (patch[i] + patch[i + 1] + patch[i + 2]) / 3;
        brightness /= patch.length / 4;
        if (brightness < 35 || brightness > 242) {
          held = 0;
          setHint(brightness < 35 ? 'Hãy đến nơi đủ sáng' : 'Tránh ánh sáng chiếu trực tiếp');
          return;
        }
        setHint('Giữ yên một chút…');
        if (!held) held = now;
        if (now - held < 350) return;
        const image = canvas.toDataURL('image/jpeg', 0.82);
        if (images.includes(image)) return;
        if (!n) baseline = m.yawRatio;
        images.push(image);
        held = 0;
        setCount(images.length);
        if (images.length === 3) {
          stop();
          done.current(images);
        }
      } catch {
        fail();
      }
    }
    async function open() {
      const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
      if (closed) return;
      const detector = await FaceLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: '/mediapipe/face_landmarker.task' },
        runningMode: 'VIDEO',
        numFaces: 2,
      });
      if (closed) {
        detector.close();
        return;
      }
      model = detector;
      const camera = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      if (closed || !video.current) {
        camera.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = camera;
      video.current.srcObject = camera;
      await video.current.play();
      tick();
    }
    const hide = () => {
      if (document.hidden && !closed) {
        stop();
        cancel.current();
      }
    };
    document.addEventListener('visibilitychange', hide);
    void open().catch(() => {
      if (!closed) fail();
    });
    return () => {
      stop();
      document.removeEventListener('visibilitychange', hide);
    };
  }, [scan]);
  return { video, hint, count, error };
}
