import { computeCompositeScore, haversineDistanceKm } from '../scoring/scoring';

describe('Matching scoring helpers', () => {
  it('computes Haversine distance accurately', () => {
    const samePoint = haversineDistanceKm(10.7769, 106.7009, 10.7769, 106.7009);
    expect(samePoint).toBe(0);

    const nearby = haversineDistanceKm(10.7769, 106.7009, 10.7869, 106.7009);
    expect(nearby).toBeGreaterThan(1.0);
    expect(nearby).toBeLessThan(1.3);
  });

  it('ranks closer, higher-rated, more experienced caregivers higher', () => {
    const strong = computeCompositeScore({
      specialtyScore: 1,
      distanceKm: 2,
      maxRadiusKm: 25,
      ratingAvg: 4.9,
      ratingCount: 20,
      experienceYears: 8,
    });
    const weaker = computeCompositeScore({
      specialtyScore: 0.9,
      distanceKm: 18,
      maxRadiusKm: 25,
      ratingAvg: 3.5,
      ratingCount: 10,
      experienceYears: 1,
    });

    expect(strong.total).toBeGreaterThan(weaker.total);
    expect(strong.total).toBeLessThanOrEqual(1);
    expect(weaker.total).toBeGreaterThanOrEqual(0);
  });
});
