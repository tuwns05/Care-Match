import { Pause, Play } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface LazyVideoProps {
  src: string;
  poster: string;
  label: string;
  className?: string;
}

export function LazyVideo({ src, poster, label, className = '' }: LazyVideoProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [pausedByUser, setPausedByUser] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !pausedByUser) {
          void el.play().then(
            () => setIsPlaying(true),
            () => setIsPlaying(false),
          );
        } else {
          el.pause();
          setIsPlaying(false);
        }
      },
      { threshold: 0.35 },
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [pausedByUser]);

  const togglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      setPausedByUser(false);
      void el.play().then(() => setIsPlaying(true));
    } else {
      setPausedByUser(true);
      el.pause();
      setIsPlaying(false);
    }
  };

  return (
    <div className={`relative overflow-hidden ${className}`}>
      <video
        ref={videoRef}
        src={src}
        poster={poster}
        muted
        loop
        playsInline
        preload="none"
        aria-label={label}
        className="h-full w-full object-cover"
      />
      <button
        type="button"
        onClick={togglePlay}
        aria-label={isPlaying ? 'Tạm dừng video' : 'Phát video'}
        className="absolute right-3 bottom-3 inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-hairline bg-page/90 text-ink backdrop-blur-xs transition-colors duration-150 hover:bg-page"
      >
        {isPlaying ? <Pause size={15} strokeWidth={1.5} /> : <Play size={15} strokeWidth={1.5} />}
      </button>
    </div>
  );
}
