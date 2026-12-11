import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { env } from '../config/env.js';
import { pool, query } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { recordAuditLog } from '../services/auditService.js';
import { logger } from '../utils/logger.js';

export const resumesRouter = Router();

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

const storageDir = path.resolve(process.cwd(), env.RESUME_STORAGE_DIR);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (ALLOWED_MIME_TYPES.has(file.mimetype) || ext === '.pdf' || ext === '.docx') {
      cb(null, true);
    } else {
      cb(new AppError(400, 'Only PDF and DOCX files are supported', 'INVALID_FILE_TYPE'));
    }
  },
});

const updateResumeSchema = z.object({
  isPrimary: z.boolean().optional(),
  parsedData: z
    .object({
      skills: z.array(z.string()).optional(),
      technologies: z.array(z.string()).optional(),
      experience_years: z.number().nullable().optional(),
      experience: z.array(z.string()).optional(),
      education: z.array(z.string()).optional(),
      projects: z.array(z.string()).optional(),
      certifications: z.array(z.string()).optional(),
    })
    .optional(),
});

async function callAiParser(
  buffer: Buffer,
  filename: string,
  mimeType: string,
): Promise<{ extracted_text: string; parsed_data: Record<string, unknown>; parse_status: string }> {
  try {
    const form = new FormData();
    const blob = new Blob([new Uint8Array(buffer)], { type: mimeType });
    form.append('file', blob, filename);

    const response = await fetch(`${env.AI_SERVICE_URL}/ai/parse-resume`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      throw new Error(`AI service returned ${response.status}`);
    }

    const data = (await response.json()) as {
      extracted_text?: string;
      parsed_data?: Record<string, unknown>;
    };

    return {
      extracted_text: data.extracted_text ?? '',
      parsed_data: data.parsed_data ?? {},
      parse_status: 'parsed',
    };
  } catch (err) {
    logger.warn({ err }, 'AI service unavailable during resume upload; saving file with pending status');
    return {
      extracted_text: '',
      parsed_data: {},
      parse_status: 'pending',
    };
  }
}

resumesRouter.post('/upload', requireAuth, upload.single('file'), async (req, res, next) => {
  try {
    const file = req.file;
    if (!file) {
      throw new AppError(400, 'Resume file is required', 'FILE_REQUIRED');
    }

    const userId = req.user!.userId;
    const ext = path.extname(file.originalname).toLowerCase() || '.pdf';
    const storedFilename = `${crypto.randomUUID()}${ext}`;
    await fs.mkdir(storageDir, { recursive: true });
    const fullPath = path.join(storageDir, storedFilename);
    await fs.writeFile(fullPath, file.buffer);

    const parsedResult = await callAiParser(file.buffer, file.originalname, file.mimetype);

    const existingCount = await query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM resumes WHERE user_id = $1',
      [userId],
    );
    const isPrimary = Number(existingCount.rows[0]?.count ?? 0) === 0;

    const inserted = await query(
      `INSERT INTO resumes (
         user_id, original_filename, stored_filename, storage_path,
         mime_type, file_size_bytes, is_primary, extracted_text,
         parsed_data, parse_status
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)
       RETURNING id, original_filename, mime_type, file_size_bytes, is_primary, extracted_text, parsed_data, parse_status, created_at`,
      [
        userId,
        file.originalname,
        storedFilename,
        fullPath,
        file.mimetype,
        file.size,
        isPrimary,
        parsedResult.extracted_text,
        JSON.stringify(parsedResult.parsed_data),
        parsedResult.parse_status,
      ],
    );

    const extractedSkills = Array.isArray(parsedResult.parsed_data.skills)
      ? (parsedResult.parsed_data.skills as string[])
      : [];

    for (const skillName of extractedSkills) {
      await query(
        `INSERT INTO user_skills (user_id, skill_name, category, source)
         VALUES ($1, $2, 'additional', 'resume')
         ON CONFLICT (user_id, skill_name) DO NOTHING`,
        [userId, skillName],
      );
    }

    await recordAuditLog({
      userId,
      action: 'RESUME_UPLOAD',
      entityType: 'resume',
      entityId: inserted.rows[0].id,
      details: { filename: file.originalname, parseStatus: parsedResult.parse_status },
      ipAddress: req.ip ?? null,
    });

    res.status(201).json({ resume: inserted.rows[0] });
  } catch (err) {
    next(err);
  }
});

resumesRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const result = await query(
      `SELECT id, original_filename, mime_type, file_size_bytes, is_primary,
              extracted_text, parsed_data, parse_status, created_at, updated_at
       FROM resumes
       WHERE user_id = $1
       ORDER BY is_primary DESC, created_at DESC`,
      [req.user!.userId],
    );
    res.json({ resumes: result.rows });
  } catch (err) {
    next(err);
  }
});

resumesRouter.put('/:id', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const resumeId = req.params.id;
    const body = updateResumeSchema.parse(req.body);

    const client = await pool.connect();
    let updatedRow: Record<string, unknown> | undefined;
    try {
      await client.query('BEGIN');

      const existing = await client.query(
        'SELECT id, parsed_data FROM resumes WHERE id = $1 AND user_id = $2',
        [resumeId, userId],
      );
      if (existing.rowCount === 0) {
        throw new AppError(404, 'Resume not found', 'RESUME_NOT_FOUND');
      }

      if (body.isPrimary) {
        await client.query('UPDATE resumes SET is_primary = FALSE WHERE user_id = $1', [userId]);
      }

      const mergedParsed = body.parsedData
        ? { ...(existing.rows[0].parsed_data || {}), ...body.parsedData }
        : existing.rows[0].parsed_data;

      const updated = await client.query(
        `UPDATE resumes
         SET is_primary = COALESCE($3, is_primary),
             parsed_data = $4::jsonb
         WHERE id = $1 AND user_id = $2
         RETURNING id, original_filename, mime_type, file_size_bytes, is_primary, extracted_text, parsed_data, parse_status, created_at, updated_at`,
        [resumeId, userId, body.isPrimary ?? null, JSON.stringify(mergedParsed)],
      );
      updatedRow = updated.rows[0];
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    res.json({ resume: updatedRow });
  } catch (err) {
    next(err);
  }
});

resumesRouter.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const resumeId = req.params.id;

    const deleted = await query<{ id: string; storage_path: string }>(
      'DELETE FROM resumes WHERE id = $1 AND user_id = $2 RETURNING id, storage_path',
      [resumeId, userId],
    );

    if (deleted.rowCount === 0) {
      throw new AppError(404, 'Resume not found', 'RESUME_NOT_FOUND');
    }

    await fs.unlink(deleted.rows[0].storage_path).catch(() => undefined);

    await recordAuditLog({
      userId,
      action: 'RESUME_DELETE',
      entityType: 'resume',
      entityId: resumeId,
      ipAddress: req.ip ?? null,
    });

    res.json({ deleted: true, id: resumeId });
  } catch (err) {
    next(err);
  }
});
