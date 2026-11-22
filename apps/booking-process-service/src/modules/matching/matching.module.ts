import { Module } from '@nestjs/common';
import { EmbeddingClient } from './embedding/embedding.client';
import { CaregiverIndexerService } from './indexing/caregiver-indexer.service';
import { IndexingProcessor } from './indexing/indexing.processor';
import { MATCHING_PORT } from './matching.port';
import { QdrantMatching } from './qdrant/qdrant-matching';
import { QdrantClientWrapper } from './qdrant/qdrant.client';
import { CriticalKeywordsChecker } from './safety/critical-keywords';
import { SimpleMatching } from './simple/simple-matching';

@Module({
  providers: [
    CriticalKeywordsChecker,
    SimpleMatching,
    QdrantClientWrapper,
    QdrantMatching,
    EmbeddingClient,
    CaregiverIndexerService,
    IndexingProcessor,
    {
      provide: MATCHING_PORT,
      useExisting: SimpleMatching,
    },
  ],
  exports: [MATCHING_PORT, SimpleMatching, QdrantMatching, CriticalKeywordsChecker],
})
export class MatchingModule {}
