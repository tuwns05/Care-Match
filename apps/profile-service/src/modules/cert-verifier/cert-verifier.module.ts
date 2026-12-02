import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import Redis from 'ioredis';
import { InternalHttpModule } from '@app/http-client';
import { CaregiverEntity } from '../caregivers/entities/caregiver.entity';
import { CertificateVerificationEntity } from '../caregivers/entities/certificate-verification.entity';
import { CertIdentityClient } from './cert-identity.client';
import { CertOcrService } from './cert-ocr.service';
import {
  CERT_CACHE_REDIS_TOKEN,
  CERT_VERIFICATION_QUEUE,
} from './cert-verifier.constants';
import { CertVerifierProcessor } from './cert-verifier.processor';
import { CertVerifierService } from './cert-verifier.service';
import { CERT_LOOKUP_PROVIDER_TOKEN } from './providers/cert-lookup-provider.interface';
import { CompositeCertLookupProvider } from './providers/composite-cert-lookup.provider';
import { HanoiCertLookupProvider } from './providers/hanoi-cert-lookup.provider';
import { MedinetCertLookupProvider } from './providers/medinet-cert-lookup.provider';
import { MockCertLookupProvider } from './providers/mock-cert-lookup.provider';

@Module({
  imports: [
    TypeOrmModule.forFeature([CaregiverEntity, CertificateVerificationEntity]),
    BullModule.registerQueue({
      name: CERT_VERIFICATION_QUEUE,
    }),
    InternalHttpModule,
  ],
  providers: [
    HanoiCertLookupProvider,
    MedinetCertLookupProvider,
    CompositeCertLookupProvider,
    MockCertLookupProvider,
    {
      provide: CERT_LOOKUP_PROVIDER_TOKEN,
      useFactory: (
        compositeProvider: CompositeCertLookupProvider,
        hanoiProvider: HanoiCertLookupProvider,
        medinetProvider: MedinetCertLookupProvider,
        mockProvider: MockCertLookupProvider,
      ) => {
        const mode = (process.env.CERT_VERIFIER_PROVIDER || 'auto').toLowerCase();
        if (mode === 'mock') return mockProvider;
        if (mode === 'hanoi') return hanoiProvider;
        if (mode === 'medinet') return medinetProvider;
        return compositeProvider;
      },
      inject: [
        CompositeCertLookupProvider,
        HanoiCertLookupProvider,
        MedinetCertLookupProvider,
        MockCertLookupProvider,
      ],
    },
    {
      provide: CERT_CACHE_REDIS_TOKEN,
      useFactory: () => {
        if (process.env.NODE_ENV === 'test') {
          return null;
        }
        const redisUrl = process.env.REDIS_URL || 'redis://127.0.0.1:6379';
        const client = new Redis(redisUrl, {
          lazyConnect: true,
          maxRetriesPerRequest: 1,
          enableOfflineQueue: false,
        });
        client.on('error', () => {
          // Handled softly during cache operations
        });
        return client;
      },
    },
    CertIdentityClient,
    CertOcrService,
    CertVerifierService,
    CertVerifierProcessor,
  ],
  exports: [CertVerifierService, CertOcrService],
})
export class CertVerifierModule {}
