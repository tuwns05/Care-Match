import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public, Roles } from '@app/common';
import { JwtUserPayload, Role } from '@app/contracts';
import { CaregiversService } from './caregivers.service';
import {
  ApproveCaregiverDto,
  CreateCaregiverProfileDto,
  ListCaregiversQueryDto,
  UpdateCaregiverProfileDto,
} from './dto/caregivers.dto';

@ApiTags('Caregivers')
@Controller('caregivers')
export class CaregiversController {
  constructor(private readonly caregiversService: CaregiversService) {}

  @ApiBearerAuth('bearer')
  @Roles(Role.CAREGIVER)
  @Post('me')
  @ApiOperation({ summary: 'Tạo hồ sơ nhân viên chăm sóc (trạng thái chờ duyệt)' })
  createMyProfile(@CurrentUser('sub') userId: string, @Body() dto: CreateCaregiverProfileDto) {
    return this.caregiversService.createMyProfile(userId, dto);
  }

  @ApiBearerAuth('bearer')
  @Roles(Role.CAREGIVER)
  @Get('me')
  @ApiOperation({ summary: 'Xem hồ sơ nhân viên của mình' })
  getMyProfile(@CurrentUser('sub') userId: string) {
    return this.caregiversService.getMyProfile(userId);
  }

  @ApiBearerAuth('bearer')
  @Roles(Role.CAREGIVER)
  @Patch('me')
  @ApiOperation({ summary: 'Sửa hồ sơ nhân viên của mình' })
  updateMyProfile(@CurrentUser('sub') userId: string, @Body() dto: UpdateCaregiverProfileDto) {
    return this.caregiversService.updateMyProfile(userId, dto);
  }

  @Public()
  @Get()
  @ApiOperation({
    summary: 'Danh sách nhân viên đã duyệt (ADMIN xem được mọi trạng thái), lọc theo chuyên ngành',
  })
  listCaregivers(@Query() query: ListCaregiversQueryDto, @CurrentUser() user?: JwtUserPayload) {
    return this.caregiversService.listCaregivers(query, user);
  }

  @Public()
  @Get(':id')
  @ApiOperation({ summary: 'Chi tiết hồ sơ nhân viên chăm sóc' })
  getCaregiverById(@Param('id') id: string) {
    return this.caregiversService.getCaregiverById(id);
  }

  @ApiBearerAuth('bearer')
  @Roles(Role.ADMIN)
  @Patch(':id/approval')
  @ApiOperation({ summary: 'Duyệt hoặc từ chối hồ sơ nhân viên (ADMIN)' })
  approveCaregiver(@Param('id') id: string, @Body() dto: ApproveCaregiverDto) {
    return this.caregiversService.approveCaregiver(id, dto);
  }
}
