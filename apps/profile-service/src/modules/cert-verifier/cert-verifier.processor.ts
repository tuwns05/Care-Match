import { OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import {
  CERT_VERIFICATION_QUEUE,
  CertVerificationJobData,
} from './cert-verifier.constants';
import { CertVerifierService } from './cert-verifier.service';

@Processor(CERT_VERIFICATION_QUEUE, {
  concurrency: 2,
  limiter: {
    max: 5,
    duration: 10000,
  },
})
export class CertVerifierProcessor extends WorkerHost {
  private readonly logger = new Logger(CertVerifierProcessor.name);

  constructor(private readonly certVerifierService: CertVerifierService) {
    super();
  }

  async process(job: Job<CertVerificationJobData>): Promise<void> {
    await this.certVerifierService.processVerificationJob(job.data);
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<CertVerificationJobData> | undefined, error: Error): Promise<void> {
    if (!job) {
      return;
    }
    const maxAttempts = job.opts.attempts ?? 1;
    this.logger.warn(
      `Cert verification job ${job.id} failed (attempt ${job.attemptsMade}/${maxAttempts}): ${error.message}`,
    );

    if (job.attemptsMade >= maxAttempts) {
      await this.certVerifierService.markFinalFailure(job.data.verificationId, error.message);
    }
  }
}
