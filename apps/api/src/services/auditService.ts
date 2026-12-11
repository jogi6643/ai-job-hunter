import { query } from '../db/pool.js';
import { logger } from '../utils/logger.js';

export interface AuditInput {
  userId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
}

export async function recordAuditLog(input: AuditInput): Promise<void> {
  try {
    await query(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details, ip_address)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
      [
        input.userId ?? null,
        input.action,
        input.entityType,
        input.entityId ?? null,
        JSON.stringify(input.details ?? {}),
        input.ipAddress ?? null,
      ],
    );
  } catch (err) {
    logger.warn({ err, action: input.action }, 'Failed to write audit log');
  }
}
