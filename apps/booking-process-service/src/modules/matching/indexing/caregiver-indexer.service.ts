import { Injectable, Logger } from '@nestjs/common';
import { CaregiverCertificateItem, CaregiverStatus } from '@app/contracts';
import { CaregiverIndexItem, ProfileClient } from '../../../clients/profile.client';
import { EmbeddingClient } from '../embedding/embedding.client';
import { CaregiverVectorPoint, QdrantClientWrapper } from '../qdrant/qdrant.client';

/** Returns normalized uppercase certificate codes that have not expired. */
export function extractActiveCertCodes(
  certificates: CaregiverCertificateItem[] | undefined,
  now = new Date(),
): string[] {
  if (!Array.isArray(certificates)) {
    return [];
  }

  const codes = new Set<string>();
  for (const cert of certificates) {
    if (typeof cert?.certCode !== 'string' || !cert.certCode.trim()) {
      continue;
    }
    if (cert.expiryDate) {
      const expiry = new Date(cert.expiryDate);
      if (!Number.isNaN(expiry.getTime()) && expiry < now) {
        continue;
      }
    }
    codes.add(cert.certCode.trim().toUpperCase());
  }
  return Array.from(codes);
}

/**
 * Builds non-PII text describing a caregiver's clinical skills for embedding.
 * Excludes personal identity fields (name, phone, ID card, certificate numbers).
 */
export function buildCaregiverEmbeddingText(cg: CaregiverIndexItem): string {
  const parts = [
    cg.major ? `Chuyên ngành: ${cg.major}` : '',
    cg.department ? `Khoa: ${cg.department}` : '',
    `Kinh nghiệm: ${Number(cg.experienceYears) || 0} năm`,
    cg.skillsDescription ? `Kỹ năng: ${cg.skillsDescription}` : '',
  ].filter(Boolean);

  return parts.join('. ');
}

@Injectable()
export class CaregiverIndexerService {
  private readonly logger = new Logger(CaregiverIndexerService.name);
  private lastSyncedAt: string | undefined;

  constructor(
    private readonly profileClient: ProfileClient,
    private readonly embeddingClient: EmbeddingClient,
    private readonly qdrantClient: QdrantClientWrapper,
  ) {}

  /** Pulls recently updated approved caregivers from profile-service and upserts their vectors. */
  async syncIncremental(): Promise<{ indexed: number }> {
    const feed = await this.profileClient.fetchCaregiverIndexFeed(this.lastSyncedAt);
    const approved = feed.items.filter((item) => item.status === CaregiverStatus.APPROVED);

    if (approved.length === 0) {
      this.lastSyncedAt = new Date().toISOString();
      return { indexed: 0 };
    }

    const points = await this.embedAndBuildPoints(approved);
    await this.qdrantClient.ensureCollection(points[0].vector.length);
    await this.qdrantClient.upsertCaregivers(points);

    this.lastSyncedAt = this.resolveLatestTimestamp(approved);
    this.logger.log(`Incremental caregiver index sync completed (indexed=${points.length})`);
    return { indexed: points.length };
  }

  /**
   * Re-indexes all approved caregivers and prunes stale points (e.g. suspended/paused caregivers).
   * Intended for nightly scheduled runs or manual recovery.
   */
  async rebuildAll(): Promise<{ indexed: number; removed: number }> {
    const feed = await this.profileClient.fetchCaregiverIndexFeed();
    const approved = feed.items.filter((item) => item.status === CaregiverStatus.APPROVED);
    const activeIds = new Set(approved.map((item) => item.userId));

    let indexed = 0;
    if (approved.length > 0) {
      const points = await this.embedAndBuildPoints(approved);
      await this.qdrantClient.ensureCollection(points[0].vector.length);
      await this.qdrantClient.upsertCaregivers(points);
      indexed = points.length;
    }

    const existingIds = await this.qdrantClient.listPointIds();
    const staleIds = existingIds.filter((id) => !activeIds.has(id));
    await this.qdrantClient.deleteCaregivers(staleIds);

    this.lastSyncedAt = this.resolveLatestTimestamp(approved);
    this.logger.log(
      `Full caregiver index rebuild completed (indexed=${indexed}, removed=${staleIds.length})`,
    );
    return { indexed, removed: staleIds.length };
  }

  private async embedAndBuildPoints(
    caregivers: CaregiverIndexItem[],
  ): Promise<CaregiverVectorPoint[]> {
    const texts = caregivers.map((cg) => buildCaregiverEmbeddingText(cg));
    const vectors = await this.embeddingClient.embed(texts, 'passage');

    return caregivers.map((cg, index) => ({
      id: cg.userId,
      vector: vectors[index],
      payload: {
        caregiverId: cg.userId,
        major: String(cg.major).toUpperCase(),
        department: cg.department || '',
        certCodes: extractActiveCertCodes(cg.certificates),
        location: { lat: Number(cg.baseLat), lon: Number(cg.baseLon) },
        ratingAvg: Number(cg.ratingAvg) || 0,
        ratingCount: Number(cg.ratingCount) || 0,
        experienceYears: Number(cg.experienceYears) || 0,
      },
    }));
  }

  private resolveLatestTimestamp(items: CaregiverIndexItem[]): string {
    let latestMs = 0;
    for (const item of items) {
      if (!item.updatedAt) continue;
      const ms = new Date(item.updatedAt).getTime();
      if (!Number.isNaN(ms) && ms > latestMs) {
        latestMs = ms;
      }
    }
    return latestMs > 0 ? new Date(latestMs).toISOString() : new Date().toISOString();
  }
}
