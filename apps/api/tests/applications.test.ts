import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';

const { mockQuery, mockClientQuery, mockRelease } = vi.hoisted(() => ({
  mockQuery: vi.fn(),
  mockClientQuery: vi.fn(),
  mockRelease: vi.fn(),
}));

vi.mock('../src/db/pool.js', () => ({
  pool: {
    connect: vi.fn(async () => ({
      query: mockClientQuery,
      release: mockRelease,
    })),
    query: mockQuery,
    end: vi.fn(),
    on: vi.fn(),
  },
  query: mockQuery,
  checkPostgresHealth: vi.fn(async () => true),
}));

vi.mock('../src/db/redis.js', () => ({
  redis: { quit: vi.fn(), on: vi.fn(), status: 'ready' },
  checkRedisHealth: vi.fn(async () => true),
}));

import { createApp } from '../src/app.js';
import { signToken } from '../src/middleware/auth.js';

describe('Phase 11 - Application Approval & Idempotency', () => {
  const app = createApp();
  const token = signToken({
    userId: '11111111-1111-1111-1111-111111111111',
    email: 'test@example.com',
    role: 'candidate',
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('POST /api/applications/:id/approve approves awaiting_approval draft', async () => {
    mockClientQuery
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: 'app-1', status: 'awaiting_approval', job_id: 'job-1' }],
      })
      .mockResolvedValueOnce({}) // INSERT application_approvals
      .mockResolvedValueOnce({
        rows: [{ id: 'app-1', status: 'manual_handoff' }],
      })
      .mockResolvedValueOnce({}); // COMMIT
    mockQuery.mockResolvedValueOnce({ rowCount: 1, rows: [] }); // audit log

    const res = await request(app)
      .post('/api/applications/app-1/approve')
      .set('Authorization', `Bearer ${token}`)
      .send({ notes: 'Approved' });

    expect(res.status).toBe(200);
    expect(res.body.application.status).toBe('manual_handoff');
  });

  it('POST /api/applications/:id/approve prevents duplicate submission with 409', async () => {
    mockClientQuery
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [{ id: 'app-1', status: 'manual_handoff', job_id: 'job-1' }],
      })
      .mockResolvedValueOnce({}); // ROLLBACK

    const res = await request(app)
      .post('/api/applications/app-1/approve')
      .set('Authorization', `Bearer ${token}`)
      .send({});

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DUPLICATE_SUBMISSION_PREVENTED');
  });

  it('POST /api/applications/:id/reject records rejection cleanly', async () => {
    mockQuery
      .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'app-2' }] }) // existing
      .mockResolvedValueOnce({ rowCount: 1, rows: [] }) // INSERT approval
      .mockResolvedValueOnce({ rows: [{ id: 'app-2', status: 'rejected' }] }) // UPDATE
      .mockResolvedValueOnce({ rowCount: 1, rows: [] }); // audit log

    const res = await request(app)
      .post('/api/applications/app-2/reject')
      .set('Authorization', `Bearer ${token}`)
      .send({ notes: 'Skip' });

    expect(res.status).toBe(200);
    expect(res.body.application.status).toBe('rejected');
  });
});
