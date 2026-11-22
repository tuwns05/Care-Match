import { Injectable, NotImplementedException } from '@nestjs/common';

@Injectable()
export class CriticalKeywordsChecker {
  containsCriticalKeyword(_text: string): boolean {
    throw new NotImplementedException();
  }
}
