import { ScoreBreakdown } from '@app/contracts';

export function computeCompositeScore(_params: {
  specialtyScore: number;
  distanceKm: number;
  ratingAvg: number;
  ratingCount: number;
  experienceYears: number;
}): ScoreBreakdown {
  throw new Error('NotImplemented in Phase 0');
}
