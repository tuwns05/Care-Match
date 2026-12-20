import { ScoreBreakdown } from '@app/contracts';

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(earthRadiusKm * c * 100) / 100;
}

export function computeCompositeScore(params: {
  specialtyScore: number;
  distanceKm: number;
  maxRadiusKm?: number;
  ratingAvg: number;
  ratingCount: number;
  experienceYears: number;
}): ScoreBreakdown {
  const maxRadius = params.maxRadiusKm && params.maxRadiusKm > 0 ? params.maxRadiusKm : 25;
  const specialty = clamp01(params.specialtyScore);
  const distance = clamp01(1 - params.distanceKm / maxRadius);
  // Bayesian smoothing so new caregivers with 0 ratings are not unfairly zeroed out
  const priorWeight = 3;
  const priorAvg = 4.0;
  const smoothedRating =
    (params.ratingAvg * params.ratingCount + priorAvg * priorWeight) /
    (params.ratingCount + priorWeight);
  const rating = clamp01(smoothedRating / 5);
  const experience = clamp01(params.experienceYears / 10);

  const total = specialty * 0.4 + distance * 0.25 + rating * 0.2 + experience * 0.15;

  return {
    specialty: round4(specialty),
    distance: round4(distance),
    rating: round4(rating),
    experience: round4(experience),
    total: round4(total),
  };
}
