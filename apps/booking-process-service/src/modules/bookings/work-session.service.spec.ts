import { state, WorkRow } from './work-session.service';
describe('Online eligibility', () => {
  const at = Date.now();
  const row = {
    session_id: 'active',
    verified_at: new Date(at),
    last_seen: new Date(at),
    failures: 0,
  } as WorkRow;
  it.each([
    [59999, 'AVAILABLE'],
    [60000, 'STALE'],
    [299999, 'STALE'],
    [300000, 'OFFLINE'],
  ] as const)('heartbeat age %i ms', (age, status) => expect(state(row, at + age)).toBe(status));
  it('requires a new scan after 12h even if GPS is current', () => {
    expect(state({ ...row, verified_at: new Date(at - 43200000) }, at)).toBe('OFFLINE');
  });
  it('expires a paused session even if connected', () => {
    expect(state({ ...row, paused_at: new Date(at - 899999) }, at)).toBe('PAUSED');
    expect(state({ ...row, paused_at: new Date(at - 900000) }, at)).toBe('OFFLINE');
  });
  it('keeps the review lock after the temporary lock expires', () => {
    expect(state({ ...row, failures: 3, locked_until: new Date(at + 1) }, at)).toBe('LOCKED');
    expect(state({ ...row, failures: 6, locked_until: new Date(at - 1) }, at)).toBe('REVIEW');
  });
});
