import { Controller, Body, Get, Post, Param, ParseUUIDPipe } from '@nestjs/common';
import { CurrentUser, Roles } from '@app/common';
import { Role } from '@app/contracts';
import { WorkSessionService, Mode, VerifySession, Ping, Control } from './work-session.service';
@Controller('bookings/online')
export class WorkSessionController {
  constructor(private sessions: WorkSessionService) {}
  @Roles(Role.CAREGIVER)
  @Get('me')
  me(@CurrentUser('sub') id: string) {
    return this.sessions.view(id);
  }
  @Roles(Role.CAREGIVER)
  @Post('mode')
  mode(@CurrentUser('sub') id: string, @Body() dto: Mode) {
    return this.sessions.mode(id, dto.auto);
  }
  @Roles(Role.CAREGIVER)
  @Post('challenge')
  challenge(@CurrentUser('sub') id: string) {
    return this.sessions.challenge(id);
  }
  @Roles(Role.CAREGIVER)
  @Post('verify')
  verify(@CurrentUser('sub') id: string, @Body() dto: VerifySession) {
    return this.sessions.verify(id, dto);
  }
  @Roles(Role.CAREGIVER)
  @Post('ping')
  ping(@CurrentUser('sub') id: string, @Body() dto: Ping) {
    return this.sessions.update(id, dto);
  }
  @Roles(Role.CAREGIVER)
  @Post('control')
  control(@CurrentUser('sub') id: string, @Body() dto: Control) {
    return this.sessions.update(id, dto);
  }
  @Roles(Role.ADMIN)
  @Get('reviews')
  reviews() {
    return this.sessions.reviews();
  }
  @Roles(Role.ADMIN)
  @Post('reviews/:id/reset')
  reset(@CurrentUser('sub') admin: string, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.sessions.reset(id, admin);
  }
}
