import { LivenessService } from './liveness.service';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EkycVerificationEntity } from './entities/ekyc-verification.entity';
import { EkycInternalController } from './ekyc-internal.controller';
import { EkycController } from './ekyc.controller';
import { EkycService } from './ekyc.service';
import { CccdOcrService } from './providers/cccd-ocr.service';
import { EKYC_PROVIDER_TOKEN } from './providers/ekyc-provider.interface';
import { FaceMatchService } from './providers/face-match.service';
import { LocalEkycProvider } from './providers/local-ekyc.provider';

@Module({
  imports: [TypeOrmModule.forFeature([EkycVerificationEntity])],
  controllers: [EkycController, EkycInternalController],
  providers: [
    LivenessService,
    EkycService,
    CccdOcrService,
    FaceMatchService,
    LocalEkycProvider,
    {
      provide: EKYC_PROVIDER_TOKEN,
      useExisting: LocalEkycProvider,
    },
  ],
  exports: [EkycService],
})
export class EkycModule {}
