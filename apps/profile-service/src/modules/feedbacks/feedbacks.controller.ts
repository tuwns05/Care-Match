import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PaginationQueryDto, Public, Roles } from '@app/common';
import { Role } from '@app/contracts';
import {
  CreateFeedbackDto,
  ListFeedbacksQueryDto,
  ResolveFeedbackDto,
} from './dto/feedbacks.dto';
import { FeedbacksService } from './feedbacks.service';

@ApiTags('Feedbacks')
@Controller()
export class FeedbacksController {
  constructor(private readonly feedbacksService: FeedbacksService) {}

  @ApiBearerAuth('bearer')
  @Roles(Role.CUSTOMER)
  @Post('feedbacks')
  @ApiOperation({ summary: 'Gửi đánh giá hoặc khiếu nại cho đơn đã hoàn thành' })
  createFeedback(@Body() dto: CreateFeedbackDto) {
    return this.feedbacksService.createFeedback(dto);
  }

  @Public()
  @Get('caregivers/:id/feedbacks')
  @ApiOperation({ summary: 'Danh sách đánh giá công khai của một nhân viên' })
  listCaregiverFeedbacks(@Param('id') caregiverId: string, @Query() query: PaginationQueryDto) {
    return this.feedbacksService.listCaregiverFeedbacks(caregiverId, query);
  }

  @ApiBearerAuth('bearer')
  @Roles(Role.ADMIN)
  @Get('feedbacks')
  @ApiOperation({ summary: 'Danh sách đánh giá và khiếu nại, lọc theo loại (ADMIN)' })
  listAllFeedbacks(@Query() query: ListFeedbacksQueryDto) {
    return this.feedbacksService.listAllFeedbacks(query);
  }

  @ApiBearerAuth('bearer')
  @Roles(Role.ADMIN)
  @Patch('feedbacks/:id')
  @ApiOperation({ summary: 'Xử lý khiếu nại (ADMIN)' })
  resolveFeedback(@Param('id') id: string, @Body() dto: ResolveFeedbackDto) {
    return this.feedbacksService.resolveFeedback(id, dto);
  }
}
