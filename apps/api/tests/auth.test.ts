import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';

// Mock DB & Redis before importing createApp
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

describe('Phase 3 API - Health, Auth & Profile', () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GET /health returns 200 with postgres & redis up', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.dependencies).toEqual({ postgres: 'up', redis: 'up' });
  });

  it('POST /api/auth/register creates user, initializes profile, and returns JWT', async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 0, rows: [] }); // email check
    mockClientQuery
      .mockResolvedValueOnce({}) // BEGIN
      .mockResolvedValueOnce({
        rows: [
          {
            id: '11111111-1111-1111-1111-111111111111',
            email: 'test@example.com',
            full_name: 'Test Candidate',
            role: 'candidate',
          },
        ],
      }) // INSERT users
      .mockResolvedValue({}); // INSERT user_profiles, skills, COMMIT
    mockQuery.mockResolvedValueOnce({ rowCount: 1, rows: [] }); // audit log

    const res = await request(app).post('/api/auth/register').send({
      email: 'test@example.com',
      password: 'StrongPassword123!',
      fullName: 'Test Candidate',
    });

    expect(res.status).toBe(201);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.email).toBe('test@example.com');
  });

  it('POST /api/auth/register rejects duplicate email with 409', async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1, rows: [{ id: 'existing-id' }] });

    const res = await request(app).post('/api/auth/register').send({
      email: 'test@example.com',
      password: 'StrongPassword123!',
      fullName: 'Test Candidate',
    });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_EXISTS');
  });

  it('POST /api/auth/login authenticates valid credentials', async () => {
    const hash = await bcrypt.hash('StrongPassword123!', 10);
    mockQuery
      .mockResolvedValueOnce({
        rowCount: 1,
        rows: [
          {
            id: '11111111-1111-1111-1111-111111111111',
            email: 'test@example.com',
            password_hash: hash,
            full_name: 'Test Candidate',
            role: 'candidate',
            is_active: true,
          },
        ],
      })
      .mockResolvedValueOnce({ rowCount: 1, rows: [] }); // audit log

    const res = await request(app).post('/api/auth/login').send({
      email: 'test@example.com',
      password: 'StrongPassword123!',
    });

    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.fullName).toBe('Test Candidate');
  });

  it('GET /api/auth/me rejects missing token with 401', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
  });

  it('GET /api/auth/me returns user for valid JWT', async () => {
    const token = signToken({
      userId: '11111111-1111-1111-1111-111111111111',
      email: 'test@example.com',
      role: 'candidate',
    });

    mockQuery.mockResolvedValueOnce({
      rowCount: 1,
      rows: [
        {
          id: '11111111-1111-1111-1111-111111111111',
          email: 'test@example.com',
          full_name: 'Test Candidate',
          role: 'candidate',
          created_at: '2026-01-01T00:00:00.000Z',
        },
      ],
    });

    const res = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe('test@example.com');
  });
});
