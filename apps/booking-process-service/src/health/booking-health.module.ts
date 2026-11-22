import { Module } from '@nestjs/common';
import axios from 'axios';
import { HealthIndicatorResult, HealthModule } from '@app/common';
import { SERVICE_NAMES } from '@app/contracts';

async function checkQdrantAndEmbedding(): Promise<Record<string, HealthIndicatorResult>> {
  const qdrantUrl = (process.env.QDRANT_URL || 'http://127.0.0.1:6333').replace(/\/+$/, '');
  const embeddingUrl = (process.env.EMBEDDING_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');

  const results: Record<string, HealthIndicatorResult> = {};

  try {
    const res = await axios.get(`${qdrantUrl}/healthz`, { timeout: 1500 });
    results.qdrant = {
      status: res.status === 200 ? 'up' : 'down',
      optional: true,
    };
  } catch (err) {
    results.qdrant = {
      status: 'down',
      optional: true,
      details: err instanceof Error ? err.message : 'Qdrant unreachable (fallback active)',
    };
  }

  try {
    const res = await axios.get(`${embeddingUrl}/health`, { timeout: 1500 });
    results.embedding = {
      status: res.status === 200 ? 'up' : 'down',
      optional: true,
    };
  } catch (err) {
    results.embedding = {
      status: 'down',
      optional: true,
      details:
        err instanceof Error ? err.message : 'Embedding service unreachable (fallback active)',
    };
  }

  return results;
}

@Module({
  imports: [
    HealthModule.register({
      serviceName: SERVICE_NAMES.BOOKING_PROCESS,
      checkDatabase: true,
      checkRedis: true,
      customIndicators: [checkQdrantAndEmbedding],
    }),
  ],
})
export class BookingHealthModule {}
