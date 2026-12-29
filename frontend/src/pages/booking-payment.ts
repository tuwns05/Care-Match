import type { Booking } from '../api/bookings.api';

export function paymentDeadline(booking: Booking) {
  const start = Date.parse(booking.startTime);
  const arrival = booking.arrivedAt ? Date.parse(booking.arrivedAt) : start;
  return Math.min(Date.parse(booking.endTime), Math.max(start, arrival) + 900000);
}

export function contactDeadline(booking: Booking, calls: string[]) {
  const first = Math.max(Date.parse(booking.startTime), Date.parse(booking.arrivedAt!));
  const last = calls.length ? Date.parse(calls[calls.length - 1]) + 300000 : first;
  return Math.max(first + calls.length * 300000, last);
}

export function cashToCollect(booking: Booking) {
  if (booking.status === 'COMPLETED')
    return Math.max(0, Number(booking.totalAmount) - (booking.billing?.deposit ?? 0));
  return Number(booking.billing?.remaining ?? booking.totalAmount);
}
