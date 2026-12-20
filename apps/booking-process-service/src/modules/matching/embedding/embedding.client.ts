import { Injectable, Logger } from '@nestjs/common';
import axios from 'axios';

export type EmbeddingInputType = 'query' | 'passage';

export interface EmbeddingResponse {
  vectors: number[][];
  dimension: number;
  model: string;
}

@Injectable()
export class EmbeddingClient {
  private readonly logger = new Logger(EmbeddingClient.name);

  async embed(texts: string[], inputType: EmbeddingInputType = 'passage'): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }

    const baseUrl = (process.env.EMBEDDING_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');
    const timeout = Number(process.env.EMBEDDING_TIMEOUT_MS || 3000);

    try {
      const response = await axios.post<EmbeddingResponse>(
        `${baseUrl}/embed`,
        {
          texts,
          input_type: inputType,
        },
        { timeout },
      );

      const vectors = response.data?.vectors;
      if (!Array.isArray(vectors) || vectors.length !== texts.length) {
        throw new Error('Embedding response format invalid or vector count mismatch');
      }
      return vectors;
    } catch (error) {
      // Never log texts (may contain sensitive medical symptom descriptions).
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Embedding request failed (count=${texts.length}): ${reason}`);
      throw error;
    }
  }

  async embedOne(text: string, inputType: EmbeddingInputType = 'query'): Promise<number[]> {
    const [vector] = await this.embed([text], inputType);
    if (!vector) {
      throw new Error('Embedding returned empty vector');
    }
    return vector;
  }
}
