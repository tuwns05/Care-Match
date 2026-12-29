import { MatchCandidate, MatchResult, ScoreBreakdown } from '@app/contracts';

export { MatchCandidate, ScoreBreakdown };

export interface MatchRequest {
  allCandidates?: boolean;
  serviceId: string;
  serviceName: string;
  requiredCertCode: string;
  symptomNote: string;
  underlyingConditions?: string;
  serviceLat: number;
  serviceLon: number;
  maxRadiusKm: number;
  availableCaregiverIds: string[];
}

export const MATCHING_PORT = 'MATCHING_PORT';

export interface MatchingPort {
  match(request: MatchRequest): Promise<MatchResult>;
}
