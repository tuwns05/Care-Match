import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { MatchCandidate } from '@app/contracts';

export const minute = 60000;
export const day = 1440 * minute;
export class Preferences {
  @IsBoolean() auto = false;
  @IsBoolean() manualFallback = true;
  @IsBoolean() recurring = false;
  @IsNumber() @Min(1) @Max(100) radius = 5;
  @IsInt() @Min(0) @Max(86400) notice = 60;
  @IsInt() @Min(0) @Max(1439) from = 0;
  @IsInt() @Min(1) @Max(1440) until = 1440;
  @IsArray() @ArrayMaxSize(200) @IsUUID('all', { each: true }) services: string[] = [];
}

export interface Scheduled {
  created: number;
  version: number;
  directUntil?: number;
  phase: 'board' | 'exclusive' | 'choice' | 'wait';
  confirmed?: boolean;
  reminded?: boolean;
  asked?: boolean;
  expanded?: boolean;
  move?: { startTime: string; expires: number };
  until?: number;
  urgent?: boolean;
  declined?: boolean;
}
export interface Dispatch {
  scheduled?: Scheduled;
  preview?: { age?: number; gender?: string; care?: string };
  v2?: boolean;
  instant?: {
    since: number;
    asap: boolean;
    phase: 'search' | 'choice' | 'wait';
    previous?: string;
    travel?: number;
    routed?: boolean;
    departure?: {
      auto: boolean;
      from: number;
      started?: number;
      warned?: string[];
      check?: number;
    };
    checked?: number;
  };
  serviceName: string;
  certificate: string;
  deadline: number;
  next: number;
  invited: string[];
  seen: string[];
  excluded: string[];
  open: boolean;
  direct?: string;
  fallback?: boolean;
  warned?: string[];
  starts?: string[];
  replacing?: boolean;
}
export function deadline(start: number, now: number, direct = false) {
  const h = (start - now) / 3600000;
  const minutes = direct
    ? h < 4
      ? 5
      : h < 12
        ? 15
        : h <= 24
          ? 30
          : 120
    : h < 4
      ? 15
      : h < 12
        ? 60
        : h < 24
          ? 240
          : h <= 72
            ? 720
            : 1440;
  return Math.min(start, now + minutes * minute);
}
export function priorityScore(c: MatchCandidate, reputation: number) {
  const s = c.scores;
  return Math.round(
    3500 * s.specialty +
      2500 * s.distance +
      1500 * s.rating +
      1500 * s.experience +
      10 * reputation,
  );
}
export interface CandidateInfo {
  id: string;
  score: number;
  hours: number;
  auto: boolean;
  manual: boolean;
  favorite: boolean;
}
export function eligible(
  p: Preferences,
  start: Date,
  end: Date,
  service: string,
  distance: number,
  now: number,
) {
  const local = new Date(start.getTime() + 7 * 3600000);
  const t = local.getUTCHours() * 60 + local.getUTCMinutes();
  return (
    p.auto &&
    distance <= p.radius &&
    start.getTime() - now >= p.notice * minute &&
    (!p.services.length || p.services.includes(service)) &&
    t >= p.from &&
    t + (end.getTime() - start.getTime()) / minute <= p.until
  );
}
export function rank(list: CandidateInfo[]) {
  const sorted = [...list].sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  const automatic = sorted.filter((c) => c.auto && c.score >= 8000);
  const ordered: CandidateInfo[] = [];
  while (automatic.length) {
    const top = automatic[0].score;
    const group = automatic.filter((c) => top - c.score <= 500);
    group.sort(
      (a, b) => Number(b.favorite) - Number(a.favorite) || a.hours - b.hours || b.score - a.score,
    );
    ordered.push(...group);
    automatic.splice(0, group.length);
  }
  return {
    auto: ordered,
    manual: sorted.filter((c) => c.manual).sort((a, b) => Number(b.favorite) - Number(a.favorite)),
  };
}

export function weeklyStarts(start: number, weeks = 1, offsets: number[] = []) {
  const days = [...new Set([0, ...offsets])].sort((a, b) => a - b);
  return Array.from({ length: weeks }, (_, w) => days.map((d) => start + (w * 7 + d) * day)).flat();
}
