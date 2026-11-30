interface BrandMarkProps {
  size?: 'sm' | 'md' | 'lg';
  showSubtitle?: boolean;
  variant?: 'inline' | 'full';
}

export function BrandMark({
  size = 'md',
  showSubtitle = false,
  variant = 'inline',
}: BrandMarkProps) {
  if (variant === 'full') {
    return (
      <img
        src="/img/logo-full.webp"
        alt="Health-Care — Điều phối & Chăm sóc Y tế Tại nhà"
        width={156}
        height={156}
        className="h-auto w-[144px] object-contain select-none"
      />
    );
  }

  const iconSize = size === 'lg' ? 40 : size === 'sm' ? 28 : 34;
  const titleClass =
    size === 'lg' ? 'text-[19px]' : size === 'sm' ? 'text-[15px]' : 'text-[17px]';

  return (
    <span className="inline-flex items-center gap-2.5 select-none">
      <img
        src="/img/logo-mark.webp"
        alt=""
        width={iconSize}
        height={iconSize}
        className="shrink-0 object-contain"
        style={{ width: iconSize, height: iconSize }}
      />
      <span className="flex flex-col">
        <span className={`${titleClass} leading-none font-semibold tracking-[-0.015em] text-ink`}>
          Health-Care
        </span>
        {showSubtitle && (
          <span className="mt-1 text-[11px] leading-none text-ink-muted">
            Điều phối &amp; chăm sóc y tế tại nhà
          </span>
        )}
      </span>
    </span>
  );
}
