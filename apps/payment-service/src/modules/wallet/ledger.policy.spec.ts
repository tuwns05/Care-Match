import { missing, net, split } from './ledger.policy';
describe('cash and voucher policy', () => {
  it('blocks a commitment that would exceed 200,000, including other shifts', () => {
    expect(missing(0, 150000, 0, 75000)).toBe(25000);
    expect(missing(0, 125000, 0, 75000)).toBe(0);
    expect(missing(0, 100000, 50000, 75000)).toBe(25000);
  });
  it('uses wallet funds first, carries debt and clears it from income', () => {
    expect(net(20000, 0, -75000)).toEqual({ balance: 0, debt: 55000 });
    expect(net(0, 55000, 85000)).toEqual({ balance: 30000, debt: 0 });
  });
  it.each([
    [500000, 0, 500000, 425000, 75000],
    [500000, 100000, 400000, 425000, -25000],
    [80000, 100000, 0, 68000, -68000],
    [101, 0, 101, 85, 16],
  ])('splits %i with voucher %i', (g, v, charge, earnings, platform) => {
    expect(split(g, v)).toEqual({ charge, earnings, platform });
  });
});
