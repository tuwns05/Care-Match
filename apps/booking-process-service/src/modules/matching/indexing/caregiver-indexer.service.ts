import { Injectable, NotImplementedException } from '@nestjs/common';

@Injectable()
export class CaregiverIndexerService {
  async syncIncremental(): Promise<void> {
    throw new NotImplementedException();
  }

  async rebuildAll(): Promise<void> {
    throw new NotImplementedException();
  }
}
