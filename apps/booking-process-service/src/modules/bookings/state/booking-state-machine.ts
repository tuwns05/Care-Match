import { BookingStatus } from '@app/contracts';

export const ALLOWED_BOOKING_TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  [BookingStatus.SEARCHING_CAREGIVER]: [
    BookingStatus.WAITING_CAREGIVER,
    BookingStatus.NO_CAREGIVER_AVAILABLE,
    BookingStatus.CANCELLED,
  ],
  [BookingStatus.WAITING_CAREGIVER]: [
    BookingStatus.WAITING_CAREGIVER,
    BookingStatus.PENDING_PAYMENT,
    BookingStatus.NO_CAREGIVER_AVAILABLE,
    BookingStatus.CANCELLED,
  ],
  [BookingStatus.PENDING_PAYMENT]: [
    BookingStatus.CONFIRMED,
    BookingStatus.EXPIRED,
    BookingStatus.CANCELLED,
  ],
  [BookingStatus.CONFIRMED]: [
    BookingStatus.IN_PROGRESS,
    BookingStatus.SEARCHING_CAREGIVER,
    BookingStatus.CANCELLED,
  ],
  [BookingStatus.IN_PROGRESS]: [BookingStatus.COMPLETED],
  [BookingStatus.COMPLETED]: [],
  [BookingStatus.CANCELLED]: [],
  [BookingStatus.NO_CAREGIVER_AVAILABLE]: [],
  [BookingStatus.EXPIRED]: [],
};
