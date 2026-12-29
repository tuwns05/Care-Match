import { Body, Controller, Get, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { CurrentUser, Roles } from '@app/common';
import { JwtUserPayload, Role } from '@app/contracts';
import { IsBoolean, IsString, Matches, MaxLength } from 'class-validator';
import { EvidenceService } from './evidence.service';
import { AttendanceRules } from './attendance.policy';

class Explanation {
  @IsString() @Matches(/\S/) @MaxLength(1500) reason: string;
}
class Evidence extends Explanation {
  @IsString()
  @MaxLength(410000)
  @Matches(/^data:image\/(?:jpeg;base64,\/9j\/|png;base64,iVBORw0KGgo)[a-zA-Z0-9+/]+=*$/)
  image: string;
}
class Decision extends Explanation {
  @IsBoolean() approve: boolean;
}

@Controller('bookings/evidence')
export class EvidenceController {
  constructor(private evidence: EvidenceService) {}
  @Get('policy')
  @Roles(Role.ADMIN)
  policy() {
    return this.evidence.policy();
  }
  @Post('policy')
  @Roles(Role.ADMIN)
  save(@CurrentUser('sub') admin: string, @Body() dto: AttendanceRules) {
    return this.evidence.configure(admin, dto);
  }
  @Get('mine')
  @Roles(Role.CAREGIVER)
  mine(@CurrentUser('sub') cg: string) {
    return this.evidence.incidents(cg);
  }
  @Get('appeals')
  @Roles(Role.ADMIN)
  appeals() {
    return this.evidence.incidents();
  }
  @Post(':id/appeal')
  @Roles(Role.CAREGIVER)
  appeal(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('sub') cg: string,
    @Body() dto: Explanation,
  ) {
    return this.evidence.appeal(id, cg, dto.reason);
  }
  @Post(':id/:cg/decision')
  @Roles(Role.ADMIN)
  decide(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('cg', ParseUUIDPipe) cg: string,
    @CurrentUser('sub') admin: string,
    @Body() dto: Decision,
  ) {
    return this.evidence.decide(id, cg, admin, dto.approve, dto.reason);
  }
  @Get('pending')
  @Roles(Role.ADMIN)
  pending() {
    return this.evidence.pending();
  }
  @Get(':id/status')
  @Roles(Role.ADMIN, Role.CAREGIVER)
  status(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: JwtUserPayload) {
    return this.evidence.status(id, user);
  }
  @Post(':id/contact')
  @Roles(Role.CAREGIVER)
  contact(@Param('id', ParseUUIDPipe) id: string, @CurrentUser('sub') cg: string) {
    return this.evidence.record(id, cg);
  }
  @Post(':id/report')
  @Roles(Role.CAREGIVER)
  report(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('sub') cg: string,
    @Body() dto: Evidence,
  ) {
    return this.evidence.record(id, cg, dto);
  }
  @Post(':id/review')
  @Roles(Role.ADMIN)
  review(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('sub') admin: string,
    @Body() dto: Decision,
  ) {
    return this.evidence.review(id, admin, dto.approve, dto.reason);
  }
  @Post(':id/dispute')
  @Roles(Role.CUSTOMER)
  dispute(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('sub') customer: string,
    @Body() dto: Explanation,
  ) {
    return this.evidence.dispute(id, customer, dto.reason);
  }
}
