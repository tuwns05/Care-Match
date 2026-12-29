import { LivenessService } from './liveness.service';
import { EnrollmentScan } from './dto/ekyc.dto';
import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '@app/common';
import { Role } from '@app/contracts';
import {
  AdminEkycDecisionDto,
  AdminListEkycQueryDto,
  OcrCccdDto,
  SubmitEkycDto,
} from './dto/ekyc.dto';
import { EkycService } from './ekyc.service';

@ApiTags('eKYC')
@ApiBearerAuth('bearer')
@Controller('ekyc')
export class EkycController {
  constructor(
    private readonly ekycService: EkycService,
    private liveness: LivenessService,
  ) {}
  @Roles(Role.CAREGIVER)
  @Post('liveness/challenge')
  challenge(@CurrentUser('sub') id: string) {
    return this.liveness.challenge(id);
  }
  @Roles(Role.CAREGIVER)
  @Post('liveness/scan')
  scan(@CurrentUser('sub') id: string, @Body() dto: EnrollmentScan) {
    return this.liveness.scan(id, dto);
  }

  @Roles(Role.CAREGIVER)
  @Post('ocr')
  @ApiOperation({ summary: 'Quét QR/OCR 6 trường thông tin từ CCCD mặt trước và mặt sau' })
  extractOcr(@Body() dto: OcrCccdDto) {
    return this.ekycService.extractOcr(dto);
  }

  @Roles(Role.CAREGIVER)
  @Get('me')
  @ApiOperation({ summary: 'Xem trạng thái xác minh danh tính eKYC của nhân viên chăm sóc' })
  getMyVerification(@CurrentUser('sub') userId: string) {
    return this.ekycService.getMyVerification(userId);
  }

  @Roles(Role.CAREGIVER)
  @Post('verify')
  @ApiOperation({
    summary: 'Gửi hồ sơ eKYC 4 bước (CCCD 2 mặt, xác minh người thật, thông tin đã kiểm tra)',
  })
  verifyForCaregiver(@CurrentUser('sub') userId: string, @Body() dto: SubmitEkycDto) {
    return this.ekycService.verifyForCaregiver(userId, dto);
  }

  @Roles(Role.ADMIN)
  @Get('admin')
  @ApiOperation({ summary: 'Danh sách hồ sơ eKYC cần duyệt hoặc đã xử lý (ADMIN)' })
  listForAdmin(@Query() query: AdminListEkycQueryDto) {
    return this.ekycService.listForAdmin(query);
  }

  @Roles(Role.ADMIN)
  @Patch('admin/:id/decision')
  @ApiOperation({ summary: 'Admin duyệt hoặc từ chối hồ sơ eKYC khi hệ thống gắn cờ cần kiểm tra' })
  decideForAdmin(@Param('id') id: string, @Body() dto: AdminEkycDecisionDto) {
    return this.ekycService.decideForAdmin(id, dto);
  }

  @Roles(Role.ADMIN)
  @Delete('admin/:id')
  @ApiOperation({ summary: 'Xóa vĩnh viễn hồ sơ eKYC đã bị từ chối khỏi cơ sở dữ liệu (ADMIN)' })
  deleteRejectedForAdmin(@Param('id') id: string) {
    return this.ekycService.deleteRejectedForAdmin(id);
  }
}
