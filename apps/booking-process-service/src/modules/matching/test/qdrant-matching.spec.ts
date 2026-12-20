import { CaregiverStatus, MatchMode, Specialty } from '@app/contracts';
import { ProfileClient } from '../../../clients/profile.client';
import { EmbeddingClient } from '../embedding/embedding.client';
import {
  buildCaregiverEmbeddingText,
  CaregiverIndexerService,
  extractActiveCertCodes,
} from '../indexing/caregiver-indexer.service';
import { MatchRequest } from '../matching.port';
import { QdrantMatching } from '../qdrant/qdrant-matching';
import { QdrantClientWrapper } from '../qdrant/qdrant.client';
import { normalizeSimilarity } from '../scoring/scoring';
import { SimpleMatching } from '../simple/simple-matching';

const sampleRequest: MatchRequest = {
  serviceId: 'svc-1',
  serviceName: 'Phục hồi chức năng',
  requiredCertCode: 'NURSE',
  symptomNote: 'Bệnh nhân sau tai biến cần tập đi lại nhẹ',
  serviceLat: 10.7769,
  serviceLon: 106.7009,
  maxRadiusKm: 15,
  availableCaregiverIds: ['cg-1', 'cg-2', 'cg-3', 'cg-4'],
};

describe('normalizeSimilarity', () => {
  it('maps cosine similarity linearly between low and high bounds with clamping', () => {
    expect(normalizeSimilarity(0.1, 0.3, 0.8)).toBe(0);
    expect(normalizeSimilarity(0.3, 0.3, 0.8)).toBe(0);
    expect(normalizeSimilarity(0.55, 0.3, 0.8)).toBe(0.5);
    expect(normalizeSimilarity(0.8, 0.3, 0.8)).toBe(1);
    expect(normalizeSimilarity(0.95, 0.3, 0.8)).toBe(1);
    expect(normalizeSimilarity(0.5, 0.8, 0.8)).toBe(0);
  });
});

describe('QdrantMatching', () => {
  let embeddingClient: jest.Mocked<EmbeddingClient>;
  let qdrantClient: jest.Mocked<QdrantClientWrapper>;
  let simpleMatching: jest.Mocked<SimpleMatching>;
  let matching: QdrantMatching;

  beforeEach(() => {
    embeddingClient = {
      embed: jest.fn(),
      embedOne: jest.fn(),
    } as unknown as jest.Mocked<EmbeddingClient>;
    qdrantClient = {
      searchCaregivers: jest.fn(),
    } as unknown as jest.Mocked<QdrantClientWrapper>;
    simpleMatching = {
      match: jest.fn(),
    } as unknown as jest.Mocked<SimpleMatching>;

    matching = new QdrantMatching(embeddingClient, qdrantClient, simpleMatching);
  });

  it('re-ranks Qdrant hits using composite score and caps output at Top 3', async () => {
    embeddingClient.embedOne.mockResolvedValue([0.1, 0.2, 0.3]);
    qdrantClient.searchCaregivers.mockResolvedValue([
      {
        caregiverId: 'cg-1',
        score: 0.78,
        payload: {
          caregiverId: 'cg-1',
          major: 'NURSE',
          department: 'Phục hồi chức năng',
          certCodes: ['NURSE'],
          location: { lat: 10.777, lon: 106.701 },
          ratingAvg: 4.9,
          ratingCount: 20,
          experienceYears: 8,
        },
      },
      {
        caregiverId: 'cg-2',
        score: 0.6,
        payload: {
          caregiverId: 'cg-2',
          major: 'NURSE',
          department: 'Nội khoa',
          certCodes: ['NURSE'],
          location: { lat: 10.79, lon: 106.71 },
          ratingAvg: 4.5,
          ratingCount: 10,
          experienceYears: 5,
        },
      },
      {
        caregiverId: 'cg-3',
        score: 0.45,
        payload: {
          caregiverId: 'cg-3',
          major: 'NURSE',
          department: 'Lão khoa',
          certCodes: ['NURSE'],
          location: { lat: 10.8, lon: 106.72 },
          ratingAvg: 4.2,
          ratingCount: 4,
          experienceYears: 3,
        },
      },
      {
        caregiverId: 'cg-4',
        score: 0.35,
        payload: {
          caregiverId: 'cg-4',
          major: 'NURSE',
          department: 'Đa khoa',
          certCodes: ['NURSE'],
          location: { lat: 10.83, lon: 106.75 },
          ratingAvg: 3.8,
          ratingCount: 5,
          experienceYears: 1,
        },
      },
    ]);

    const result = await matching.match(sampleRequest);

    expect(result.mode).toBe(MatchMode.QDRANT);
    expect(result.candidates).toHaveLength(3);
    expect(result.candidates[0].caregiverId).toBe('cg-1');
    expect(result.candidates[0].scores.total).toBeGreaterThan(result.candidates[1].scores.total);
    expect(embeddingClient.embedOne).toHaveBeenCalledWith(expect.any(String), 'query');
  });

  it('falls back to SimpleMatching with MatchMode.FALLBACK when embedding times out', async () => {
    embeddingClient.embedOne.mockRejectedValue(new Error('timeout of 3000ms exceeded'));
    simpleMatching.match.mockResolvedValue({
      mode: MatchMode.SIMPLE,
      candidates: [
        {
          caregiverId: 'cg-2',
          distanceKm: 1.5,
          scores: { specialty: 1, distance: 1, rating: 0.85, experience: 0.5, total: 0.89 },
        },
      ],
    });

    const result = await matching.match(sampleRequest);

    expect(result.mode).toBe(MatchMode.FALLBACK);
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0].caregiverId).toBe('cg-2');
    expect(simpleMatching.match).toHaveBeenCalledWith(sampleRequest);
  });
});

describe('CaregiverIndexerService', () => {
  it('excludes expired certs and builds non-PII embedding text', () => {
    const now = new Date('2026-06-01T00:00:00.000Z');
    const active = extractActiveCertCodes(
      [
        { certCode: 'nurse', expiryDate: '2027-01-01' },
        { certCode: 'OLD_CERT', expiryDate: '2025-01-01' },
        { certCode: 'rehab' },
      ],
      now,
    );
    expect(active).toEqual(['NURSE', 'REHAB']);

    const text = buildCaregiverEmbeddingText({
      id: 'profile-1',
      userId: 'cg-1',
      major: Specialty.NURSE,
      department: 'Phục hồi chức năng',
      experienceYears: 6,
      skillsDescription: 'Chăm sóc sau tai biến, vật lý trị liệu',
      certificates: [],
      baseAddress: 'Q1',
      baseLat: 10.77,
      baseLon: 106.7,
      ratingAvg: 4.8,
      ratingCount: 12,
      status: CaregiverStatus.APPROVED,
    });
    expect(text).toContain('NURSE');
    expect(text).toContain('Phục hồi chức năng');
    expect(text).toContain('6 năm');
  });

  it('rebuilds collection with non-PII payload and prunes stale caregivers', async () => {
    const profileClient = {
      fetchCaregiverIndexFeed: jest.fn().mockResolvedValue({
        count: 1,
        items: [
          {
            id: 'p1',
            userId: 'cg-active',
            major: Specialty.NURSE,
            department: 'Nội khoa',
            experienceYears: 5,
            skillsDescription: 'Theo dõi huyết áp',
            certificates: [{ certCode: 'NURSE', certNumber: 'SECRET-123' }],
            baseAddress: 'Q1',
            baseLat: 10.77,
            baseLon: 106.7,
            ratingAvg: 4.7,
            ratingCount: 9,
            status: CaregiverStatus.APPROVED,
            updatedAt: '2026-06-01T10:00:00.000Z',
          },
        ],
      }),
    } as unknown as ProfileClient;

    const embeddingClient = {
      embed: jest.fn().mockResolvedValue([[0.1, 0.2, 0.3]]),
    } as unknown as EmbeddingClient;

    const qdrantClient = {
      ensureCollection: jest.fn().mockResolvedValue(undefined),
      upsertCaregivers: jest.fn().mockResolvedValue(undefined),
      listPointIds: jest.fn().mockResolvedValue(['cg-active', 'cg-suspended']),
      deleteCaregivers: jest.fn().mockResolvedValue(undefined),
    } as unknown as QdrantClientWrapper;

    const indexer = new CaregiverIndexerService(profileClient, embeddingClient, qdrantClient);
    const result = await indexer.rebuildAll();

    expect(result).toEqual({ indexed: 1, removed: 1 });
    expect(qdrantClient.ensureCollection).toHaveBeenCalledWith(3);
    expect(qdrantClient.upsertCaregivers).toHaveBeenCalledWith([
      {
        id: 'cg-active',
        vector: [0.1, 0.2, 0.3],
        payload: {
          caregiverId: 'cg-active',
          major: 'NURSE',
          department: 'Nội khoa',
          certCodes: ['NURSE'],
          location: { lat: 10.77, lon: 106.7 },
          ratingAvg: 4.7,
          ratingCount: 9,
          experienceYears: 5,
        },
      },
    ]);
    expect(qdrantClient.deleteCaregivers).toHaveBeenCalledWith(['cg-suspended']);
  });
});
