const DAY = 86_400_000;

export function bookingWindow(
  now: number,
  start: number,
  weeks: number,
  offsets: number[],
  rules: { days: number; weeks: number; slots: number },
) {
  const instant = start <= now + 3_600_000;
  const count = instant ? 1 : weeks * (1 + offsets.length);
  const last = instant ? start : start + DAY * (7 * (weeks - 1) + Math.max(0, ...offsets));
  const limit = now + DAY * rules.days;
  let error = '';
  if (!Number.isFinite(start) || start <= now) error = 'Chọn thời gian bắt đầu trong tương lai.';
  else if (!instant && weeks > rules.weeks) error = `Mỗi chuỗi tối đa ${rules.weeks} tuần.`;
  else if (count > rules.slots) error = `Đã chọn ${count} ca, mỗi chuỗi tối đa ${rules.slots} ca.`;
  else if (last > limit) error = `Ca cuối phải bắt đầu trong vòng ${rules.days} ngày tới.`;
  return { instant, count, last, limit, error };
}
