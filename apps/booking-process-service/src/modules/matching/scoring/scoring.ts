import { ScoreBreakdown } from '@app/contracts';

const ROAD_DISTANCE_FACTOR = 1.3;
const FULL_DISTANCE_SCORE_KM = 3;
const DEFAULT_MAX_DISTANCE_KM = 15;
const BAYESIAN_PRIOR_RATING = 4.0;
const BAYESIAN_PRIOR_WEIGHT = 5;

const WEIGHT_SPECIALTY = 0.35;
const WEIGHT_DISTANCE = 0.3;
const WEIGHT_RATING = 0.2;
const WEIGHT_EXPERIENCE = 0.15;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

/** Computes straight-line distance in meters between two WGS84 coordinates. */
export function haversineDistanceMeters(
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
  return earthRadiusKm * c * 1000;
}

export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  return Math.round(haversineDistanceMeters(lat1, lon1, lat2, lon2) / 10) / 100;
}

/**
 * Calibrates raw cosine similarity from [low, high] linearly into [0, 1].
 * Thresholds are configurable via SIMILARITY_LOW / SIMILARITY_HIGH for model tuning.
 */
export function normalizeSimilarity(
  rawScore: number,
  low = Number(process.env.SIMILARITY_LOW ?? 0.3),
  high = Number(process.env.SIMILARITY_HIGH ?? 0.8),
): number {
  if (!Number.isFinite(rawScore) || high <= low) {
    return 0;
  }
  return round4(clamp01((rawScore - low) / (high - low)));
}

/**
 * Computes explainable 4-criteria matching score in [0, 1]:
 * - specialty (35%): calibrated semantic similarity or rule score
 * - distance  (30%): road-adjusted Haversine (x1.3); <= 3 km is 1.0, decays linearly to 0 at maxRadius
 * - rating    (20%): Bayesian average (prior 4.0, weight 5) to avoid penalizing new caregivers
 * - experience (15%): capped at 10 years
 */
export function computeCompositeScore(params: {
  specialtyScore: number;
  distanceKm: number;
  maxRadiusKm?: number;
  ratingAvg: number;
  ratingCount: number;
  experienceYears: number;
}): ScoreBreakdown {
  const maxRadius =
    params.maxRadiusKm && params.maxRadiusKm > FULL_DISTANCE_SCORE_KM
      ? params.maxRadiusKm
      : DEFAULT_MAX_DISTANCE_KM;

  const specialty = clamp01(params.specialtyScore);
  const adjustedKm = params.distanceKm * ROAD_DISTANCE_FACTOR;
  const distance =
    adjustedKm <= FULL_DISTANCE_SCORE_KM
      ? 1
      : clamp01(1 - (adjustedKm - FULL_DISTANCE_SCORE_KM) / (maxRadius - FULL_DISTANCE_SCORE_KM));

  const smoothedRating =
    (params.ratingAvg * params.ratingCount + BAYESIAN_PRIOR_RATING * BAYESIAN_PRIOR_WEIGHT) /
    (params.ratingCount + BAYESIAN_PRIOR_WEIGHT);
  const rating = clamp01(smoothedRating / 5);
  const experience = clamp01(params.experienceYears / 10);

  const total =
    specialty * WEIGHT_SPECIALTY +
    distance * WEIGHT_DISTANCE +
    rating * WEIGHT_RATING +
    experience * WEIGHT_EXPERIENCE;

  return {
    specialty: round4(specialty),
    distance: round4(distance),
    rating: round4(rating),
    experience: round4(experience),
    total: round4(total),
  };
}
