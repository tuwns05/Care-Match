import { Injectable } from '@nestjs/common';
import { CaregiverStatus, MatchCandidate, MatchMode, MatchResult, Specialty } from '@app/contracts';
import { CaregiverIndexItem, ProfileClient } from '../../../clients/profile.client';
import { MatchingPort, MatchRequest } from '../matching.port';
import { computeCompositeScore, haversineDistanceKm } from '../scoring/scoring';

@Injectable()
export class SimpleMatching implements MatchingPort {
  constructor(private readonly profileClient: ProfileClient) {}

  async match(request: MatchRequest): Promise<MatchResult> {
    if (request.availableCaregiverIds.length === 0) {
      return { mode: MatchMode.SIMPLE, candidates: [] };
    }

    const availableSet = new Set(request.availableCaregiverIds);
    const feed = await this.profileClient.fetchCaregiverIndexFeed();
    const requiredCert = request.requiredCertCode?.trim().toUpperCase();

    const candidates: MatchCandidate[] = [];

    for (const cg of feed.items) {
      if (cg.status !== CaregiverStatus.APPROVED) continue;
      if (!availableSet.has(cg.userId)) continue;

      const specialtyScore = SimpleMatching.computeSpecialtyMatch(cg, requiredCert);
      if (specialtyScore === 0) continue;

      const distanceKm = haversineDistanceKm(
        request.serviceLat,
        request.serviceLon,
        cg.baseLat,
        cg.baseLon,
      );
      if (request.maxRadiusKm > 0 && distanceKm > request.maxRadiusKm) {
        continue;
      }

      const scores = computeCompositeScore({
        specialtyScore,
        distanceKm,
        maxRadiusKm: request.maxRadiusKm,
        ratingAvg: Number(cg.ratingAvg) || 0,
        ratingCount: Number(cg.ratingCount) || 0,
        experienceYears: Number(cg.experienceYears) || 0,
      });

      candidates.push({
        caregiverId: cg.userId,
        distanceKm,
        scores,
      });
    }

    candidates.sort((a, b) => b.scores.total - a.scores.total);
    return {
      mode: MatchMode.SIMPLE,
      candidates,
    };
  }

  static computeSpecialtyMatch(cg: CaregiverIndexItem, requiredCert?: string): number {
    const cgMajor = typeof cg.major === 'string' ? cg.major.trim().toUpperCase() : '';
    const isGeneralCare = !requiredCert || requiredCert === 'NONE' || requiredCert === 'ANY';
    if (isGeneralCare) {
      return cgMajor === Specialty.CAREGIVER ? 0.8 : 0;
    }

    if (cgMajor === Specialty.CAREGIVER) {
      return 0;
    }

    const certs = Array.isArray(cg.certificates) ? cg.certificates : [];
    const hasExactCert = certs.some(
      (c) => typeof c?.certCode === 'string' && c.certCode.trim().toUpperCase() === requiredCert,
    );
    if (hasExactCert) return 1.0;

    if (cgMajor === requiredCert) {
      return 0.9;
    }

    return 0;
  }
}
