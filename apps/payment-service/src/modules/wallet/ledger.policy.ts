export const debtLimit = 200000;
export function split(gross: number, discount: number) {
  const charge = Math.max(0, gross - discount);
  const earnings = Math.floor(gross / 100) * 85 + Math.floor(((gross % 100) * 85) / 100);
  return { charge, earnings, platform: charge - earnings };
}
export function missing(balance: number, debt: number, committed: number, extra: number) {
  return Math.max(0, debt + committed + extra - balance - debtLimit);
}
export function net(balance: number, debt: number, delta: number) {
  const result = balance - debt + delta;
  return { balance: Math.max(0, result), debt: Math.max(0, -result) };
}
