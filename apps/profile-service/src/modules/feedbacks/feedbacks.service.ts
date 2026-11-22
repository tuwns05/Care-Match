import { Injectable, NotImplementedException } from '@nestjs/common';
import { PaginationQueryDto } from '@app/common';
import {
  CreateFeedbackDto,
  ListFeedbacksQueryDto,
  ResolveFeedbackDto,
} from './dto/feedbacks.dto';

@Injectable()
export class FeedbacksService {
  async createFeedback(_dto: CreateFeedbackDto) {
    throw new NotImplementedException();
  }

  async listCaregiverFeedbacks(_caregiverId: string, _query: PaginationQueryDto) {
    throw new NotImplementedException();
  }

  async listAllFeedbacks(_query: ListFeedbacksQueryDto) {
    throw new NotImplementedException();
  }

  async resolveFeedback(_id: string, _dto: ResolveFeedbackDto) {
    throw new NotImplementedException();
  }
}
