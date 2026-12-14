import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, PaginationQueryDto, Public, Roles } from '@app/common';
import { JwtUserPayload, Role } from '@app/contracts';
import { CreateFeedbackDto, ListFeedbacksQueryDto, ResolveFeedbackDto } from './dto/feedbacks.dto';
import { FeedbacksService } from './feedbacks.service';

@ApiTags('Feedbacks')
@Controller()
export class FeedbacksController {
  constructor(private readonly feedbacksService: FeedbacksService) {}

  @ApiBearerAuth('bearer')
  @Roles(Role.CUSTOMER)
  @Post('feedbacks')
  @ApiOperation({ summary: 'Gửi đánh giá hoặc khiếu nại cho đơn đã hoàn thành' })
  createFeedback(@CurrentUser() user: JwtUserPayload, @Body() dto: CreateFeedbackDto) {
    return this.feedbacksService.createFeedback(user.sub, dto);
  }

  @ApiBearerAuth('bearer')
  @Roles(Role.CUSTOMER)
  @Get('feedbacks/me')
  @ApiOperation({ summary: 'Lịch sử đánh giá/khiếu nại tôi đã gửi (CUSTOMER)' })
  listMyFeedbacks(@CurrentUser() user: JwtUserPayload, @Query() query: ListFeedbacksQueryDto) {
    return this.feedbacksService.listByCustomer(user.sub, query);
  }

  @ApiBearerAuth('bearer')
  @Roles(Role.ADMIN)
  @Get('feedbacks')
  @ApiOperation({ summary: 'Danh sách đánh giá và khiếu nại, lọc theo loại/trạng thái (ADMIN)' })
  listAllFeedbacks(@Query() query: ListFeedbacksQueryDto) {
    return this.feedbacksService.listAllFeedbacks(query);
  }

  @ApiBearerAuth('bearer')
  @Roles(Role.ADMIN)
  @Patch('feedbacks/:id')
  @ApiOperation({ summary: 'Xử lý khiếu nại (ADMIN)' })
  resolveFeedback(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ResolveFeedbackDto) {
    return this.feedbacksService.resolveFeedback(id, dto);
  }

  @ApiBearerAuth('bearer')
  @Roles(Role.CAREGIVER)
  @Get('caregivers/me/feedbacks')
  @ApiOperation({ summary: 'Đánh giá về tôi (CAREGIVER)' })
  listFeedbacksAboutMe(@CurrentUser() user: JwtUserPayload, @Query() query: PaginationQueryDto) {
    return this.feedbacksService.listByCaregiverUser(user.sub, query);
  }

  @Public()
  @Get('caregivers/:id/feedbacks')
  @ApiOperation({ summary: 'Danh sách đánh giá công khai của một nhân viên' })
  listCaregiverFeedbacks(@Param('id', ParseUUIDPipe) caregiverId: string, @Query() query: PaginationQueryDto) {
    return this.feedbacksService.listCaregiverFeedbacks(caregiverId, query);
  }

  @Public()
  @Get('caregivers/:id/feedbacks/summary')
  @ApiOperation({ summary: 'Điểm trung bình và phân bố sao của nhân viên' })
  getCaregiverSummary(@Param('id', ParseUUIDPipe) caregiverId: string) {
    return this.feedbacksService.getCaregiverSummary(caregiverId);
  }
}