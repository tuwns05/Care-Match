import { Injectable, NotImplementedException } from '@nestjs/common';
import { MatchResult } from '@app/contracts';
import { MatchingPort, MatchRequest } from '../matching.port';

@Injectable()
export class QdrantMatching implements MatchingPort {
  async match(_request: MatchRequest): Promise<MatchResult> {
    throw new NotImplementedException();
  }
}
