import { Router } from 'express';
import { z } from 'zod';
import { pool, query } from '../db/pool.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { recordAuditLog } from '../services/auditService.js';

export const profileRouter = Router();

const skillInputSchema = z.object({
  skillName: z.string().min(1).max(120),
  category: z.enum(['primary', 'additional', 'ai', 'cloud', 'other']).default('additional'),
  proficiencyLevel: z.string().max(50).nullable().optional(),
  yearsExperience: z.number().min(0).max(60).nullable().optional(),
});

const updateProfileSchema = z.object({
  fullName: z.string().min(2).max(255).optional(),
  experienceYears: z.number().min(0).max(60).nullable().optional(),
  currentRole: z.string().max(255).nullable().optional(),
  preferredRoles: z.array(z.string().max(120)).optional(),
  preferredLocations: z.array(z.string().max(120)).optional(),
  preferredCategories: z.array(z.string().max(80)).optional(),
  highestQualification: z.string().max(255).nullable().optional(),
  degreeSpecialization: z.string().max(255).nullable().optional(),
  percentageOrCgpa: z.string().max(50).nullable().optional(),
  graduationYear: z.number().int().min(1950).max(2050).nullable().optional(),
  dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  category: z.string().max(50).nullable().optional(),
  expectedSalaryMin: z.number().int().min(0).nullable().optional(),
  expectedSalaryMax: z.number().int().min(0).nullable().optional(),
  salaryCurrency: z.string().max(10).optional(),
  certifications: z.array(z.string().max(200)).optional(),
  skills: z.array(skillInputSchema).optional(),
});

profileRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.userId;

    const profileRes = await query(
      `SELECT u.id AS user_id, u.email, u.full_name,
              p.experience_years, p.current_job_title AS current_role, p.preferred_roles,
              p.preferred_locations, p.preferred_categories,
              p.highest_qualification, p.degree_specialization,
              p.percentage_or_cgpa, p.graduation_year, p.date_of_birth,
              p.category, p.expected_salary_min, p.expected_salary_max,
              p.salary_currency, p.certifications,
              p.notification_preferences, p.ai_preferences, p.updated_at
       FROM users u
       LEFT JOIN user_profiles p ON p.user_id = u.id
       WHERE u.id = $1`,
      [userId],
    );

    if (profileRes.rowCount === 0) {
      throw new AppError(404, 'Profile not found', 'PROFILE_NOT_FOUND');
    }

    const skillsRes = await query(
      `SELECT id, skill_name, category, proficiency_level, years_experience, source
       FROM user_skills
       WHERE user_id = $1
       ORDER BY category, skill_name`,
      [userId],
    );

    res.json({
      profile: profileRes.rows[0],
      skills: skillsRes.rows,
    });
  } catch (err) {
    next(err);
  }
});

profileRouter.put('/', requireAuth, async (req, res, next) => {
  try {
    const userId = req.user!.userId;
    const body = updateProfileSchema.parse(req.body);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      if (body.fullName !== undefined) {
        await client.query('UPDATE users SET full_name = $1 WHERE id = $2', [
          body.fullName.trim(),
          userId,
        ]);
      }

      await client.query(
        `INSERT INTO user_profiles (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING`,
        [userId],
      );

      await client.query(
        `UPDATE user_profiles SET
           experience_years = COALESCE($2, experience_years),
           current_job_title = COALESCE($3, current_job_title),
           preferred_roles = COALESCE($4, preferred_roles),
           preferred_locations = COALESCE($5, preferred_locations),
           preferred_categories = COALESCE($6, preferred_categories),
           highest_qualification = CASE WHEN $7::boolean THEN $8 ELSE highest_qualification END,
           degree_specialization = CASE WHEN $9::boolean THEN $10 ELSE degree_specialization END,
           percentage_or_cgpa = CASE WHEN $11::boolean THEN $12 ELSE percentage_or_cgpa END,
           graduation_year = CASE WHEN $13::boolean THEN $14 ELSE graduation_year END,
           date_of_birth = CASE WHEN $15::boolean THEN $16::date ELSE date_of_birth END,
           category = CASE WHEN $17::boolean THEN $18 ELSE category END,
           expected_salary_min = CASE WHEN $19::boolean THEN $20 ELSE expected_salary_min END,
           expected_salary_max = CASE WHEN $21::boolean THEN $22 ELSE expected_salary_max END,
           salary_currency = COALESCE($23, salary_currency),
           certifications = COALESCE($24, certifications)
         WHERE user_id = $1`,
        [
          userId,
          body.experienceYears ?? null,
          body.currentRole ?? null,
          body.preferredRoles ?? null,
          body.preferredLocations ?? null,
          body.preferredCategories ?? null,
          body.highestQualification !== undefined,
          body.highestQualification ?? null,
          body.degreeSpecialization !== undefined,
          body.degreeSpecialization ?? null,
          body.percentageOrCgpa !== undefined,
          body.percentageOrCgpa ?? null,
          body.graduationYear !== undefined,
          body.graduationYear ?? null,
          body.dateOfBirth !== undefined,
          body.dateOfBirth ?? null,
          body.category !== undefined,
          body.category ?? null,
          body.expectedSalaryMin !== undefined,
          body.expectedSalaryMin ?? null,
          body.expectedSalaryMax !== undefined,
          body.expectedSalaryMax ?? null,
          body.salaryCurrency ?? null,
          body.certifications ?? null,
        ],
      );

      if (body.skills !== undefined) {
        await client.query(`DELETE FROM user_skills WHERE user_id = $1 AND source = 'profile'`, [
          userId,
        ]);
        for (const s of body.skills) {
          await client.query(
            `INSERT INTO user_skills (user_id, skill_name, category, proficiency_level, years_experience, source)
             VALUES ($1, $2, $3, $4, $5, 'profile')
             ON CONFLICT (user_id, skill_name) DO UPDATE SET
               category = EXCLUDED.category,
               proficiency_level = EXCLUDED.proficiency_level,
               years_experience = EXCLUDED.years_experience`,
            [
              userId,
              s.skillName.trim(),
              s.category,
              s.proficiencyLevel ?? null,
              s.yearsExperience ?? null,
            ],
          );
        }
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    await recordAuditLog({
      userId,
      action: 'PROFILE_UPDATE',
      entityType: 'user_profile',
      entityId: userId,
      ipAddress: req.ip ?? null,
    });

    const updated = await query('SELECT * FROM user_profiles WHERE user_id = $1', [userId]);
    const skills = await query(
      'SELECT id, skill_name, category, proficiency_level, years_experience, source FROM user_skills WHERE user_id = $1 ORDER BY category, skill_name',
      [userId],
    );

    res.json({
      profile: updated.rows[0],
      skills: skills.rows,
    });
  } catch (err) {
    next(err);
  }
});
