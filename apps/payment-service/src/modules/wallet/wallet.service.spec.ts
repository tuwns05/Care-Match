import { calculateBookingShares } from './wallet.service';

describe('calculateBookingShares', () => {
  it('splits a booking into 85% caregiver earnings and 15% platform revenue', () => {
    expect(calculateBookingShares(720000)).toEqual({
      caregiverAmount: 612000,
      platformAmount: 108000,
    });
  });

  it('keeps the total exact when a VND amount does not divide evenly', () => {
    expect(calculateBookingShares(101)).toEqual({
      caregiverAmount: 85,
      platformAmount: 16,
    });
  });
});
