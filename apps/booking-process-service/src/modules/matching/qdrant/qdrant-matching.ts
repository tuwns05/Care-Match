import { Injectable, Logger } from '@nestjs/common';
import { MatchCandidate, MatchMode, MatchResult } from '@app/contracts';
import { EmbeddingClient } from '../embedding/embedding.client';
import { MatchingPort, MatchRequest } from '../matching.port';
import {
  computeCompositeScore,
  haversineDistanceKm,
  normalizeSimilarity,
} from '../scoring/scoring';
import { SimpleMatching } from '../simple/simple-matching';
import { QdrantClientWrapper } from './qdrant.client';

export const QDRANT_SEARCH_LIMIT = 20;
export const TOP_K_CANDIDATES = 3;

@Injectable()
export class QdrantMatching implements MatchingPort {
  private readonly logger = new Logger(QdrantMatching.name);

  constructor(
    private readonly embeddingClient: EmbeddingClient,
    private readonly qdrantClient: QdrantClientWrapper,
    private readonly simpleMatching: SimpleMatching,
  ) {}

  /**
   * Two-stage hybrid matching:
   * 1. Embed query text transiently in RAM and retrieve top 20 filtered hits from Qdrant.
   * 2. Re-rank using the explainable 4-criteria formula and return top 3 candidates.
   * Falls back seamlessly to SimpleMatching if Embedding or Qdrant fails/times out.
   */
  async match(request: MatchRequest): Promise<MatchResult> {
    if (request.availableCaregiverIds.length === 0) {
      return { mode: MatchMode.QDRANT, candidates: [] };
    }

    try {
      // Transient in-memory query string: never persisted to Qdrant or written to logs.
      const queryText = [
        request.serviceName,
        request.symptomNote,
        request.underlyingConditions || '',
      ]
        .map((part) => part.trim())
        .filter(Boolean)
        .join('. ');

      const queryVector = await this.embeddingClient.embedOne(queryText, 'query');

      const hits = await this.qdrantClient.searchCaregivers(
        queryVector,
        {
          availableCaregiverIds: request.availableCaregiverIds,
          requiredCertCode: request.requiredCertCode,
          serviceLat: request.serviceLat,
          serviceLon: request.serviceLon,
          maxRadiusKm: request.maxRadiusKm,
        },
        request.allCandidates
          ? Math.max(QDRANT_SEARCH_LIMIT, request.availableCaregiverIds.length)
          : QDRANT_SEARCH_LIMIT,
      );

      const candidates: MatchCandidate[] = hits.map((hit) => {
        const distanceKm = haversineDistanceKm(
          request.serviceLat,
          request.serviceLon,
          hit.payload.location.lat,
          hit.payload.location.lon,
        );
        const scores = computeCompositeScore({
          specialtyScore: normalizeSimilarity(hit.score),
          distanceKm,
          maxRadiusKm: request.maxRadiusKm,
          ratingAvg: hit.payload.ratingAvg,
          ratingCount: hit.payload.ratingCount,
          experienceYears: hit.payload.experienceYears,
        });

        return {
          caregiverId: hit.caregiverId,
          distanceKm,
          scores,
        };
      });

      candidates.sort((a, b) => b.scores.total - a.scores.total);

      return {
        mode: MatchMode.QDRANT,
        candidates: request.allCandidates ? candidates : candidates.slice(0, TOP_K_CANDIDATES),
      };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(`QdrantMatching unavailable, falling back to SimpleMatching: ${reason}`);

      const fallback = await this.simpleMatching.match(request);
      return {
        mode: MatchMode.FALLBACK,
        candidates: request.allCandidates
          ? fallback.candidates
          : fallback.candidates.slice(0, TOP_K_CANDIDATES),
      };
    }
  }
}
