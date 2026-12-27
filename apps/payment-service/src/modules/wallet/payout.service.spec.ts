import { apportion } from './payout.service';
it('returns the entire charge without paying out reversed funds', () => {
  expect(apportion(425000, 500000, 500000)).toEqual({ remaining: 0, platform: -75000 });
});
it('splits partial voucher refunds without losing a dong', () => {
  const { remaining, platform } = apportion(425000, 400000, 200001);
  expect(remaining + platform + 200001).toBe(425000);
});
it('does not debit cash already received by the worker', () => {
  expect(apportion(0, 500000, 100000)).toEqual({ remaining: 0, platform: -100000 });
});
it('retains all earnings on rejection, even for zero charge', () => {
  expect(apportion(425000, 0, 0)).toEqual({ remaining: 425000, platform: 0 });
});
it('rejects overpayment', () => expect(() => apportion(85, 100, 101)).toThrow());
