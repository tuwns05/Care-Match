import { reportText, finishAt, Field } from './shift.service';
const fields: Field[] = [{ label: 'Kết quả', type: 'number', required: true, unit: 'kg' }];
const report = (value: string, reason = '') =>
  reportText(fields, { summary: 'OK', answers: [{ value, reason }] });
it('requires results or an explanation', () => {
  expect(() => report('')).toThrow();
  expect(report('', 'bận')).toContain('bận');
});
it('validates numeric results including zero', () => {
  expect(() => report('oops')).toThrow();
  expect(report('0')).toContain('0 kg');
});
it('requires approval before scheduled end', () => {
  expect(() => finishAt({ early: 'pending' }, 10, 9)).toThrow();
  expect(finishAt({ early: 'rejected' }, 10, 11)).toBe(10);
});
it('bills to approval even if checkout happens later', () =>
  expect(finishAt({ early: 'approved', approved: 8 }, 10, 13)).toBe(8));
