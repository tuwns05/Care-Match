import { Injectable } from '@nestjs/common';
import { QdrantClient } from '@qdrant/js-client-rest';
import { Specialty } from '@app/contracts';

/**
 * Non-PII payload stored alongside each caregiver vector in Qdrant.
 * Never store names, phone numbers, ID cards, certificate numbers, or patient medical data here.
 */
export interface CaregiverVectorPayload {
  caregiverId: string;
  major: string;
  department: string;
  certCodes: string[];
  location: { lat: number; lon: number };
  ratingAvg: number;
  ratingCount: number;
  experienceYears: number;
}

export interface CaregiverVectorPoint {
  id: string;
  vector: number[];
  payload: CaregiverVectorPayload;
}

export interface CaregiverSearchFilter {
  availableCaregiverIds: string[];
  requiredCertCode?: string;
  serviceLat?: number;
  serviceLon?: number;
  maxRadiusKm?: number;
}

export interface CaregiverSearchHit {
  caregiverId: string;
  score: number;
  payload: CaregiverVectorPayload;
}

@Injectable()
export class QdrantClientWrapper {
  private readonly client: QdrantClient;

  constructor() {
    const url = process.env.QDRANT_URL || 'http://127.0.0.1:6333';
    this.client = new QdrantClient({ url, checkCompatibility: false });
  }

  getClient(): QdrantClient {
    return this.client;
  }

  getCollectionName(): string {
    return process.env.QDRANT_COLLECTION || 'caregivers';
  }

  /**
   * Ensures the target collection and payload indexes exist for filterable HNSW search.
   * Safe to call repeatedly before upsert operations.
   */
  async ensureCollection(
    vectorSize: number,
    collectionName = this.getCollectionName(),
  ): Promise<void> {
    const { exists } = await this.client.collectionExists(collectionName);
    if (exists) {
      return;
    }

    await this.client.createCollection(collectionName, {
      vectors: {
        size: vectorSize,
        distance: 'Cosine',
      },
    });

    await Promise.all([
      this.client.createPayloadIndex(collectionName, {
        field_name: 'caregiverId',
        field_schema: 'keyword',
      }),
      this.client.createPayloadIndex(collectionName, {
        field_name: 'certCodes',
        field_schema: 'keyword',
      }),
      this.client.createPayloadIndex(collectionName, {
        field_name: 'major',
        field_schema: 'keyword',
      }),
      this.client.createPayloadIndex(collectionName, {
        field_name: 'location',
        field_schema: 'geo',
      }),
    ]);
  }

  async upsertCaregivers(
    points: CaregiverVectorPoint[],
    collectionName = this.getCollectionName(),
  ): Promise<void> {
    if (points.length === 0) {
      return;
    }
    await this.client.upsert(collectionName, {
      wait: true,
      points: points.map((point) => ({
        id: point.id,
        vector: point.vector,
        payload: point.payload as unknown as Record<string, unknown>,
      })),
    });
  }

  async deleteCaregivers(ids: string[], collectionName = this.getCollectionName()): Promise<void> {
    if (ids.length === 0) {
      return;
    }
    await this.client.delete(collectionName, {
      wait: true,
      points: ids,
    });
  }

  /** Paginates through all point IDs (no payload/vector transfer) to prune stale entries. */
  async listPointIds(collectionName = this.getCollectionName()): Promise<string[]> {
    const { exists } = await this.client.collectionExists(collectionName);
    if (!exists) {
      return [];
    }

    const ids: string[] = [];
    let offset: string | number | Record<string, unknown> | null | undefined = undefined;

    do {
      const page = await this.client.scroll(collectionName, {
        limit: 256,
        offset,
        with_payload: false,
        with_vector: false,
      });

      for (const point of page.points) {
        ids.push(String(point.id));
      }
      offset = page.next_page_offset;
    } while (offset !== null && offset !== undefined);

    return ids;
  }

  /**
   * Executes filtered semantic search (Cosine similarity) over indexed caregivers.
   * Qdrant evaluates hard filters (availability, certificate/major, geo radius) during HNSW traversal.
   */
  async searchCaregivers(
    vector: number[],
    filter: CaregiverSearchFilter,
    limit = 20,
    collectionName = this.getCollectionName(),
  ): Promise<CaregiverSearchHit[]> {
    if (filter.availableCaregiverIds.length === 0) {
      return [];
    }

    const must: Record<string, unknown>[] = [
      {
        key: 'caregiverId',
        match: { any: filter.availableCaregiverIds },
      },
    ];

    const requiredCert = filter.requiredCertCode?.trim().toUpperCase();
    const isGeneralCare = !requiredCert || requiredCert === 'NONE' || requiredCert === 'ANY';
    if (isGeneralCare) {
      must.push({ key: 'major', match: { value: Specialty.CAREGIVER } });
    } else {
      must.push({
        key: 'major',
        match: { any: [Specialty.DOCTOR, Specialty.NURSE, Specialty.THERAPIST] },
      });
      must.push({
        should: [
          { key: 'certCodes', match: { value: requiredCert } },
          { key: 'major', match: { value: requiredCert } },
        ],
      });
    }

    if (
      filter.maxRadiusKm &&
      filter.maxRadiusKm > 0 &&
      filter.serviceLat !== undefined &&
      filter.serviceLon !== undefined
    ) {
      // Qdrant geo_radius expects radius in meters.
      must.push({
        key: 'location',
        geo_radius: {
          center: { lat: filter.serviceLat, lon: filter.serviceLon },
          radius: filter.maxRadiusKm * 1000,
        },
      });
    }

    const response = await this.client.query(collectionName, {
      query: vector,
      filter: { must },
      limit,
      with_payload: true,
    });

    return response.points.map((point) => {
      const payload = point.payload as unknown as CaregiverVectorPayload;
      return {
        caregiverId: payload?.caregiverId || String(point.id),
        score: point.score,
        payload,
      };
    });
  }
}
