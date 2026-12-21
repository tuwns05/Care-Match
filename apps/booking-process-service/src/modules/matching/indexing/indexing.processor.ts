import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Job, Queue } from 'bullmq';
import { CaregiverIndexerService } from './caregiver-indexer.service';

export const CAREGIVER_INDEXING_QUEUE = 'caregiver-indexing';
export const SYNC_INCREMENTAL_JOB = 'sync-incremental';
export const REBUILD_ALL_JOB = 'rebuild-all';

@Injectable()
@Processor(CAREGIVER_INDEXING_QUEUE)
export class IndexingProcessor extends WorkerHost implements OnModuleInit {
  private readonly logger = new Logger(IndexingProcessor.name);

  constructor(
    @InjectQueue(CAREGIVER_INDEXING_QUEUE)
    private readonly queue: Queue,
    private readonly caregiverIndexer: CaregiverIndexerService,
  ) {
    super();
  }

  /**
   * Registers repeatable pull-sync jobs (every 60s incremental, nightly 03:00 full rebuild)
   * only when running outside tests with Qdrant matching enabled.
   */
  async onModuleInit(): Promise<void> {
    if (process.env.NODE_ENV === 'test' || process.env.MATCHING_MODE !== 'qdrant') {
      return;
    }

    try {
      await this.queue.add(
        SYNC_INCREMENTAL_JOB,
        {},
        {
          removeOnComplete: true,
          removeOnFail: 5,
        },
      );
      await this.queue.add(
        SYNC_INCREMENTAL_JOB,
        {},
        {
          jobId: 'caregiver-sync-incremental',
          repeat: { every: 60_000 },
          removeOnComplete: true,
          removeOnFail: 10,
        },
      );
      await this.queue.add(
        REBUILD_ALL_JOB,
        {},
        {
          jobId: 'caregiver-rebuild-all',
          repeat: { pattern: '0 3 * * *' },
          removeOnComplete: true,
          removeOnFail: 5,
        },
      );
    } catch (error) {
      this.logger.warn(
        `Could not schedule caregiver indexing jobs: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  async process(job: Job): Promise<void> {
    if (job.name === REBUILD_ALL_JOB) {
      await this.caregiverIndexer.rebuildAll();
      return;
    }
    if (job.name === SYNC_INCREMENTAL_JOB) {
      await this.caregiverIndexer.syncIncremental();
    }
  }
}
