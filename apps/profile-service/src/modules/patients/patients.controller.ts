import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, PaginationQueryDto, Roles } from '@app/common';
import { Role } from '@app/contracts';
import { CreatePatientDto, UpdatePatientDto } from './dto/patients.dto';
import { PatientsService } from './patients.service';

@ApiTags('Patients')
@ApiBearerAuth('bearer')
@Roles(Role.CUSTOMER)
@Controller('patients')
export class PatientsController {
  constructor(private readonly patientsService: PatientsService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách người được chăm sóc của mình' })
  listMyPatients(@CurrentUser('sub') customerId: string, @Query() query: PaginationQueryDto) {
    return this.patientsService.listMyPatients(customerId, query);
  }

  @Post()
  @ApiOperation({ summary: 'Thêm người được chăm sóc (tiền sử bệnh, dị ứng)' })
  createPatient(@CurrentUser('sub') customerId: string, @Body() dto: CreatePatientDto) {
    return this.patientsService.createPatient(customerId, dto);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Xem chi tiết hồ sơ người được chăm sóc' })
  getPatientById(@CurrentUser('sub') customerId: string, @Param('id') id: string) {
    return this.patientsService.getPatientById(customerId, id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Sửa hồ sơ người được chăm sóc' })
  updatePatient(
    @CurrentUser('sub') customerId: string,
    @Param('id') id: string,
    @Body() dto: UpdatePatientDto,
  ) {
    return this.patientsService.updatePatient(customerId, id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Ẩn hồ sơ người được chăm sóc (soft delete)' })
  hidePatient(@CurrentUser('sub') customerId: string, @Param('id') id: string) {
    return this.patientsService.hidePatient(customerId, id);
  }
}
