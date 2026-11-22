import { Injectable, NotImplementedException } from '@nestjs/common';

@Injectable()
export class EmbeddingClient {
  async embed(_texts: string[]): Promise<number[][]> {
    throw new NotImplementedException();
  }
}
