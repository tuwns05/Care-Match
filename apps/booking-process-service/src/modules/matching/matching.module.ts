import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { InternalHttpModule } from '@app/http-client';
import { ProfileClient } from '../../clients/profile.client';
import { EmbeddingClient } from './embedding/embedding.client';
import { CaregiverIndexerService } from './indexing/caregiver-indexer.service';
import { CAREGIVER_INDEXING_QUEUE, IndexingProcessor } from './indexing/indexing.processor';
import { MATCHING_PORT } from './matching.port';
import { QdrantMatching } from './qdrant/qdrant-matching';
import { QdrantClientWrapper } from './qdrant/qdrant.client';
import { CriticalKeywordsChecker } from './safety/critical-keywords';
import { SimpleMatching } from './simple/simple-matching';

@Module({
  imports: [
    InternalHttpModule,
    BullModule.registerQueue({
      name: CAREGIVER_INDEXING_QUEUE,
    }),
  ],
  providers: [
    ProfileClient,
    CriticalKeywordsChecker,
    SimpleMatching,
    QdrantClientWrapper,
    QdrantMatching,
    EmbeddingClient,
    CaregiverIndexerService,
    IndexingProcessor,
    {
      provide: MATCHING_PORT,
      useFactory: (simple: SimpleMatching, qdrant: QdrantMatching) =>
        process.env.MATCHING_MODE === 'qdrant' ? qdrant : simple,
      inject: [SimpleMatching, QdrantMatching],
    },
  ],
  exports: [
    MATCHING_PORT,
    SimpleMatching,
    QdrantMatching,
    QdrantClientWrapper,
    CaregiverIndexerService,
    CriticalKeywordsChecker,
    ProfileClient,
  ],
})
export class MatchingModule {}
