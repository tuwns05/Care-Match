import { Body, Post, ParseUUIDPipe } from '@nestjs/common';
import {
  IsIn,
  IsArray,
  ArrayMaxSize,
  ArrayMinSize,
  IsString,
  MaxLength,
  Matches,
} from 'class-validator';
import { FaceMatchService } from './providers/face-match.service';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EkycVerificationEntity } from './entities/ekyc-verification.entity';
import { EkycStatus } from '@app/contracts';
import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { InternalKeyGuard, InternalRoute } from '@app/common';
import { EkycService } from './ekyc.service';

class SessionFrames {
  @IsIn(['passive', 'left', 'right']) first: 'passive' | 'left' | 'right';
  @IsArray()
  @ArrayMinSize(3)
  @ArrayMaxSize(3)
  @IsString({ each: true })
  @MaxLength(220000, { each: true })
  @Matches(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/, { each: true })
  frames: string[];
}
@ApiTags('Internal - eKYC')
@ApiSecurity('internal-key')
@InternalRoute()
@UseGuards(InternalKeyGuard)
@Controller('internal/ekyc')
export class EkycInternalController {
  constructor(
    private readonly ekycService: EkycService,
    private faces: FaceMatchService,
    @InjectRepository(EkycVerificationEntity) private records: Repository<EkycVerificationEntity>,
  ) {}
  @Post('users/:userId/session')
  async verifySession(
    @Param('userId', new ParseUUIDPipe()) userId: string,
    @Body() dto: SessionFrames,
  ) {
    const record = await this.records.findOne({
      where: { userId, status: EkycStatus.VERIFIED },
      select: { selfieImage: true },
    });
    if (!record?.selfieImage) return { result: 'unverified' };
    try {
      return { result: await this.faces.verifySession(record.selfieImage, dto.frames, dto.first) };
    } catch {
      return { result: 'retry' };
    }
  }

  @Get('users/:userId')
  @ApiOperation({
    summary: 'Lấy họ tên và trạng thái eKYC của user cho các service nội bộ (chỉ đọc)',
  })
  async getUserEkycSummary(@Param('userId') userId: string) {
    const verification = await this.ekycService.getMyVerification(userId);
    return {
      userId: verification.userId,
      fullName: verification.fullName,
      status: verification.status,
    };
  }
}
