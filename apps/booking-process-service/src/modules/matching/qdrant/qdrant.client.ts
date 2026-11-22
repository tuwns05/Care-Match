import { Injectable, NotImplementedException } from '@nestjs/common';
import { QdrantClient } from '@qdrant/js-client-rest';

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

  async ensureCollection(): Promise<void> {
    throw new NotImplementedException();
  }
}
