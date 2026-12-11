import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockQuery } = vi.hoisted(() => ({
  mockQuery: vi.fn(),
}));

vi.mock('../src/db/pool.js', () => ({
  pool: { query: mockQuery, on: vi.fn(), connect: vi.fn(), end: vi.fn() },
  query: mockQuery,
  checkPostgresHealth: vi.fn(async () => true),
}));

import { dispatchNotification, isWithinQuietHours } from '../src/services/notificationService.js';

describe('Phase 10 - Notifications & Quiet Hours', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.TELEGRAM_CHAT_ID;
  });

  it('isWithinQuietHours handles overnight quiet windows accurately', () => {
    const lateNight = new Date('2026-12-11T23:30:00');
    const midday = new Date('2026-12-11T13:00:00');
    expect(isWithinQuietHours('22:00', '08:00', lateNight)).toBe(true);
    expect(isWithinQuietHours('22:00', '08:00', midday)).toBe(false);
  });

  it('dispatchNotification suppresses duplicates when dedupe_key conflicts', async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 0, rows: [] });
    const res = await dispatchNotification({
      userId: 'user-1',
      channel: 'telegram',
      notificationType: 'new_match',
      title: 'Match',
      message: 'Body',
      dedupeKey: 'dup-key-1',
    });
    expect(res.status).toBe('skipped');
    expect(res.reason).toContain('Duplicate');
  });

  it('dispatchNotification safely skips when Telegram credentials are not configured', async () => {
    mockQuery
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'notif-1' }] })
      .mockResolvedValueOnce({ rowCount: 1, rows: [] });

    const res = await dispatchNotification({
      userId: 'user-1',
      channel: 'telegram',
      notificationType: 'new_match',
      title: 'Match',
      message: 'Body',
      dedupeKey: 'unique-key-1',
      bypassQuietHours: true,
    });
    expect(res.status).toBe('skipped');
    expect(res.reason).toContain('not configured');
  });
});
