import { randomUUID } from 'crypto';
import { QdrantClientWrapper } from '../src/modules/matching/qdrant/qdrant.client';

describe('QdrantClientWrapper Integration Tests (Real Docker Qdrant)', () => {
  const qdrantWrapper = new QdrantClientWrapper();
  const collectionName = `caregivers_test_${randomUUID().replace(/-/g, '')}`;

  const cgRehabNearby = randomUUID();
  const cgGeneralNearby = randomUUID();
  const cgFarAway = randomUUID();

  afterAll(async () => {
    try {
      await qdrantWrapper.getClient().deleteCollection(collectionName);
    } catch {
      // Ignore cleanup errors if collection was never created
    }
  });

  it('creates collection, upserts vectors, filters by availability/cert/geo, ranks cosine, and deletes', async () => {
    await qdrantWrapper.ensureCollection(4, collectionName);

    await qdrantWrapper.upsertCaregivers(
      [
        {
          id: cgRehabNearby,
          vector: [0.95, 0.05, 0.0, 0.0],
          payload: {
            caregiverId: cgRehabNearby,
            major: 'THERAPIST',
            department: 'Phục hồi chức năng',
            certCodes: ['NURSE', 'REHAB'],
            location: { lat: 10.777, lon: 106.701 },
            ratingAvg: 4.9,
            ratingCount: 15,
            experienceYears: 7,
          },
        },
        {
          id: cgGeneralNearby,
          vector: [0.1, 0.9, 0.0, 0.0],
          payload: {
            caregiverId: cgGeneralNearby,
            major: 'NURSE',
            department: 'Chăm sóc cơ bản',
            certCodes: ['NURSE'],
            location: { lat: 10.778, lon: 106.702 },
            ratingAvg: 4.5,
            ratingCount: 8,
            experienceYears: 3,
          },
        },
        {
          id: cgFarAway,
          vector: [0.99, 0.01, 0.0, 0.0],
          payload: {
            caregiverId: cgFarAway,
            major: 'THERAPIST',
            department: 'Phục hồi chức năng',
            certCodes: ['NURSE', 'REHAB'],
            location: { lat: 11.2, lon: 107.1 }, // > 50 km away
            ratingAvg: 5.0,
            ratingCount: 20,
            experienceYears: 10,
          },
        },
      ],
      collectionName,
    );

    const hits = await qdrantWrapper.searchCaregivers(
      [1.0, 0.0, 0.0, 0.0],
      {
        availableCaregiverIds: [cgRehabNearby, cgGeneralNearby, cgFarAway],
        requiredCertCode: 'NURSE',
        serviceLat: 10.7769,
        serviceLon: 106.7009,
        maxRadiusKm: 15,
      },
      10,
      collectionName,
    );

    // cgFarAway is excluded by geo_radius filter despite highest vector similarity
    expect(hits.map((h) => h.caregiverId)).toEqual([cgRehabNearby, cgGeneralNearby]);
    expect(hits[0].score).toBeGreaterThan(hits[1].score);

    // Availability filter restricts result to cgGeneralNearby only
    const filtered = await qdrantWrapper.searchCaregivers(
      [1.0, 0.0, 0.0, 0.0],
      {
        availableCaregiverIds: [cgGeneralNearby],
        requiredCertCode: 'NURSE',
        serviceLat: 10.7769,
        serviceLon: 106.7009,
        maxRadiusKm: 15,
      },
      10,
      collectionName,
    );
    expect(filtered.map((h) => h.caregiverId)).toEqual([cgGeneralNearby]);

    await qdrantWrapper.deleteCaregivers([cgFarAway], collectionName);
    const remainingIds = await qdrantWrapper.listPointIds(collectionName);
    expect(remainingIds).not.toContain(cgFarAway);
    expect(remainingIds).toContain(cgRehabNearby);
    expect(remainingIds).toContain(cgGeneralNearby);
  });
});
