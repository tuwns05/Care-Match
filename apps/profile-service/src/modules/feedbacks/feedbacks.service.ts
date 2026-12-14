import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, FindOptionsWhere, Repository } from 'typeorm';
import { AppException, PaginationQueryDto, createPaginatedResult } from '@app/common';
import { CaregiverEntity } from '../caregivers/entities/caregiver.entity';
import { CreateFeedbackDto, ListFeedbacksQueryDto, ResolveFeedbackDto } from './dto/feedbacks.dto';
import { FeedbackEntity } from './entities/feedback.entity';

const TYPE_REVIEW = 'REVIEW';
const TYPE_COMPLAINT = 'COMPLAINT';

@Injectable()
export class FeedbacksService {
  constructor(
    @InjectRepository(FeedbackEntity)
    private readonly feedbackRepo: Repository<FeedbackEntity>,
    @InjectRepository(CaregiverEntity)
    private readonly caregiverRepo: Repository<CaregiverEntity>,
    private readonly dataSource: DataSource,
  ) {}

  async createFeedback(customerId: string, dto: CreateFeedbackDto) {
    if (dto.type === TYPE_REVIEW && dto.rating == null) {
      throw new AppException(HttpStatus.BAD_REQUEST, 'RATING_REQUIRED', 'Đánh giá cần số sao từ 1 đến 5');
    }
    if (dto.type === TYPE_COMPLAINT && !dto.comment?.trim()) {
      throw new AppException(HttpStatus.BAD_REQUEST, 'COMPLAINT_CONTENT_REQUIRED', 'Khiếu nại cần có nội dung');
    }

    // TODO: kiểm tra booking thuộc customer này và đã COMPLETED (booking_db nằm ở service khác),
    // đồng thời lấy caregiverId từ booking thay vì nhận từ client.
    await this.findCaregiverOrFail(dto.caregiverId);

    const existed = await this.feedbackRepo.findOne({
      where: { bookingId: dto.bookingId, type: dto.type },
    });
    if (existed) throw this.duplicateError();

    const isReview = dto.type === TYPE_REVIEW;
    try {
      return await this.dataSource.transaction(async (manager) => {
        const saved = await manager.save(
          manager.create(FeedbackEntity, {
            bookingId: dto.bookingId,
            customerId,
            caregiverId: dto.caregiverId,
            type: dto.type,
            rating: isReview ? dto.rating! : null,
            comment: dto.comment?.trim() || null,
            status: 'OPEN',
          }),
        );

        if (isReview) {
          // Cập nhật điểm trung bình trên hồ sơ caregiver (rating_avg, rating_count)
          await manager.query(
            `UPDATE caregivers c
             SET rating_avg = s.avg, rating_count = s.cnt
             FROM (
               SELECT COUNT(*)::int AS cnt, COALESCE(ROUND(AVG(rating)::numeric, 2), 0) AS avg
               FROM feedbacks
               WHERE caregiver_id = $1 AND type = 'REVIEW' AND rating IS NOT NULL
             ) s
             WHERE c.id = $1`,
            [dto.caregiverId],
          );
        }
        return saved;
      });
    } catch (err) {
      // Hai request cùng lúc vi phạm UNIQUE (booking_id, type)
      if ((err as { code?: string }).code === '23505') throw this.duplicateError();
      throw err;
    }
  }

  // Public: chỉ trả đánh giá, không lộ khiếu nại
  async listCaregiverFeedbacks(caregiverId: string, query: PaginationQueryDto) {
    return this.paginate({ caregiverId, type: TYPE_REVIEW }, query);
  }

  async listAllFeedbacks(query: ListFeedbacksQueryDto) {
    const where: FindOptionsWhere<FeedbackEntity> = {};
    if (query.type) where.type = query.type;
    if (query.status) where.status = query.status;
    return this.paginate(where, query);
  }

  async resolveFeedback(id: string, dto: ResolveFeedbackDto) {
    const feedback = await this.feedbackRepo.findOne({ where: { id } });
    if (!feedback) {
      throw new AppException(HttpStatus.NOT_FOUND, 'FEEDBACK_NOT_FOUND', 'Không tìm thấy phản hồi');
    }
    if (feedback.type !== TYPE_COMPLAINT) {
      throw new AppException(HttpStatus.BAD_REQUEST, 'ONLY_COMPLAINT_RESOLVABLE', 'Chỉ xử lý được khiếu nại');
    }
    feedback.status = dto.status;
    feedback.resolutionNote = dto.resolutionNote?.trim() || null;
    return this.feedbackRepo.save(feedback);
  }

  // ---- Lịch sử theo vai trò ----

  /** Customer: đánh giá + khiếu nại mình đã gửi */
  async listByCustomer(customerId: string, query: ListFeedbacksQueryDto) {
    const where: FindOptionsWhere<FeedbackEntity> = { customerId };
    if (query.type) where.type = query.type;
    if (query.status) where.status = query.status;
    return this.paginate(where, query);
  }

  /** Caregiver: chỉ thấy đánh giá (REVIEW) về mình, khiếu nại chỉ admin và customer gửi mới thấy */
  async listByCaregiverUser(userId: string, query: PaginationQueryDto) {
    const caregiver = await this.caregiverRepo.findOne({ where: { userId } });
    if (!caregiver) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'CAREGIVER_PROFILE_NOT_FOUND',
        'Bạn chưa tạo hồ sơ nhân viên chăm sóc',
      );
    }
    return this.paginate({ caregiverId: caregiver.id, type: TYPE_REVIEW }, query);
  }

  async getCaregiverSummary(caregiverId: string) {
    await this.findCaregiverOrFail(caregiverId);
    const rows = await this.feedbackRepo
      .createQueryBuilder('f')
      .select('f.rating', 'rating')
      .addSelect('COUNT(*)::int', 'count')
      .where('f.caregiver_id = :caregiverId', { caregiverId })
      .andWhere('f.type = :type', { type: TYPE_REVIEW })
      .andWhere('f.rating IS NOT NULL')
      .groupBy('f.rating')
      .getRawMany<{ rating: number; count: number }>();

    const distribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let total = 0;
    let sum = 0;
    for (const r of rows) {
      distribution[Number(r.rating)] = r.count;
      total += r.count;
      sum += Number(r.rating) * r.count;
    }
    return {
      caregiverId,
      totalReviews: total,
      averageRating: total ? Number((sum / total).toFixed(2)) : 0,
      distribution,
    };
  }

  private async findCaregiverOrFail(id: string) {
    const caregiver = await this.caregiverRepo.findOne({ where: { id } });
    if (!caregiver) {
      throw new AppException(HttpStatus.NOT_FOUND, 'CAREGIVER_NOT_FOUND', 'Không tìm thấy hồ sơ nhân viên chăm sóc');
    }
    return caregiver;
  }

  private duplicateError() {
    return new AppException(
      HttpStatus.CONFLICT,
      'FEEDBACK_ALREADY_EXISTS',
      'Đơn này đã có phản hồi loại này rồi',
    );
  }

  private async paginate(where: FindOptionsWhere<FeedbackEntity>, query: PaginationQueryDto) {
    const page = query.page || 1;
    const limit = query.limit || 20;
    const [items, total] = await this.feedbackRepo.findAndCount({
      where,
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return createPaginatedResult(items, total, page, limit);
  }
}