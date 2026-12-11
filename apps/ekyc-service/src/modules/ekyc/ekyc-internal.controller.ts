import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { InternalKeyGuard, InternalRoute } from '@app/common';
import { EkycService } from './ekyc.service';

@ApiTags('Internal - eKYC')
@ApiSecurity('internal-key')
@InternalRoute()
@UseGuards(InternalKeyGuard)
@Controller('internal/ekyc')
export class EkycInternalController {
  constructor(private readonly ekycService: EkycService) {}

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
