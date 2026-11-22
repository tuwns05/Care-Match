import { Injectable, NotImplementedException } from '@nestjs/common';

@Injectable()
export class IndexingProcessor {
  async handleSyncJob(): Promise<void> {
    throw new NotImplementedException();
  }
}
