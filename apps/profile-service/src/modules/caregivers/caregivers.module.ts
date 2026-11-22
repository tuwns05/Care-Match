import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CaregiversInternalController } from './caregivers-internal.controller';
import { CaregiversController } from './caregivers.controller';
import { CaregiversService } from './caregivers.service';
import { CaregiverEntity } from './entities/caregiver.entity';

@Module({
  imports: [TypeOrmModule.forFeature([CaregiverEntity])],
  controllers: [CaregiversController, CaregiversInternalController],
  providers: [CaregiversService],
})
export class CaregiversModule {}
