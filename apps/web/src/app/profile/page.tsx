'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { DashboardShell } from '@/components/DashboardShell';
import { useAuth } from '@/context/AuthContext';
import { profileApi, UserSkill } from '@/lib/api';
import { Plus, Save, X } from 'lucide-react';

function splitCsv(value: string): string[] {
  return value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export default function ProfilePage() {
  const { user, loading: authLoading } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Editable fields
  const [fullName, setFullName] = useState('');
  const [experienceYears, setExperienceYears] = useState('');
  const [currentRole, setCurrentRole] = useState('');
  const [preferredRolesCsv, setPreferredRolesCsv] = useState('');
  const [preferredLocationsCsv, setPreferredLocationsCsv] = useState('');
  const [preferredCategoriesCsv, setPreferredCategoriesCsv] = useState('');

  // Eligibility fields (never assumed; user-entered)
  const [highestQualification, setHighestQualification] = useState('');
  const [degreeSpecialization, setDegreeSpecialization] = useState('');
  const [percentageOrCgpa, setPercentageOrCgpa] = useState('');
  const [graduationYear, setGraduationYear] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [category, setCategory] = useState('');
  const [expectedSalaryMin, setExpectedSalaryMin] = useState('');
  const [expectedSalaryMax, setExpectedSalaryMax] = useState('');
  const [certificationsCsv, setCertificationsCsv] = useState('');

  // Skills
  const [skills, setSkills] = useState<UserSkill[]>([]);
  const [newSkillName, setNewSkillName] = useState('');
  const [newSkillCategory, setNewSkillCategory] = useState<UserSkill['category']>('primary');

  useEffect(() => {
    if (!user) {
      setLoading(false);
      return;
    }

    profileApi
      .get()
      .then(({ profile, skills: loadedSkills }) => {
        setFullName(profile.full_name || '');
        setExperienceYears(profile.experience_years != null ? String(profile.experience_years) : '');
        setCurrentRole(profile.current_role || '');
        setPreferredRolesCsv((profile.preferred_roles || []).join(', '));
        setPreferredLocationsCsv((profile.preferred_locations || []).join(', '));
        setPreferredCategoriesCsv((profile.preferred_categories || []).join(', '));
        setHighestQualification(profile.highest_qualification || '');
        setDegreeSpecialization(profile.degree_specialization || '');
        setPercentageOrCgpa(profile.percentage_or_cgpa || '');
        setGraduationYear(profile.graduation_year != null ? String(profile.graduation_year) : '');
        setDateOfBirth(profile.date_of_birth ? profile.date_of_birth.slice(0, 10) : '');
        setCategory(profile.category || '');
        setExpectedSalaryMin(profile.expected_salary_min != null ? String(profile.expected_salary_min) : '');
        setExpectedSalaryMax(profile.expected_salary_max != null ? String(profile.expected_salary_max) : '');
        setCertificationsCsv((profile.certifications || []).join(', '));
        setSkills(loadedSkills || []);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load profile'))
      .finally(() => setLoading(false));
  }, [user]);

  const addSkill = () => {
    const trimmed = newSkillName.trim();
    if (!trimmed) return;
    if (skills.some((s) => (s.skill_name || s.skillName)?.toLowerCase() === trimmed.toLowerCase())) {
      setNewSkillName('');
      return;
    }
    setSkills((prev) => [...prev, { skillName: trimmed, skill_name: trimmed, category: newSkillCategory }]);
    setNewSkillName('');
  };

  const removeSkill = (name: string) => {
    setSkills((prev) => prev.filter((s) => (s.skill_name || s.skillName) !== name));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setError(null);

    try {
      await profileApi.update({
        fullName: fullName.trim() || undefined,
        experienceYears: experienceYears ? Number(experienceYears) : null,
        currentRole: currentRole.trim() || null,
        preferredRoles: splitCsv(preferredRolesCsv),
        preferredLocations: splitCsv(preferredLocationsCsv),
        preferredCategories: splitCsv(preferredCategoriesCsv),
        highestQualification: highestQualification.trim() || null,
        degreeSpecialization: degreeSpecialization.trim() || null,
        percentageOrCgpa: percentageOrCgpa.trim() || null,
        graduationYear: graduationYear ? Number(graduationYear) : null,
        dateOfBirth: dateOfBirth || null,
        category: category.trim() || null,
        expectedSalaryMin: expectedSalaryMin ? Number(expectedSalaryMin) : null,
        expectedSalaryMax: expectedSalaryMax ? Number(expectedSalaryMax) : null,
        certifications: splitCsv(certificationsCsv),
        skills: skills.map((s) => ({
          skillName: s.skill_name || s.skillName || '',
          category: s.category,
        })),
      });
      setMessage('Profile saved successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardShell
      title="Profile & Preferences"
      subtitle="All fields are editable — eligibility details are never assumed"
    >
      {!authLoading && !user ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Please{' '}
            <Link href="/login" className="text-indigo-500 font-medium hover:underline">
              sign in
            </Link>{' '}
            or{' '}
            <Link href="/register" className="text-indigo-500 font-medium hover:underline">
              create an account
            </Link>{' '}
            to view and edit your profile.
          </p>
        </div>
      ) : loading ? (
        <div className="text-sm text-slate-500">Loading profile...</div>
      ) : (
        <form onSubmit={handleSave} className="space-y-6">
          {message && (
            <div className="rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
              {message}
            </div>
          )}
          {error && (
            <div className="rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* Section 1: Professional Summary & Preferences */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="text-base font-semibold">Professional Profile & Preferences</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Full Name</label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Current Role</label>
                <input
                  type="text"
                  value={currentRole}
                  onChange={(e) => setCurrentRole(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Experience (Years)</label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={experienceYears}
                  onChange={(e) => setExperienceYears(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Preferred Roles (comma-separated)
                </label>
                <textarea
                  rows={2}
                  value={preferredRolesCsv}
                  onChange={(e) => setPreferredRolesCsv(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Preferred Locations (comma-separated)
                </label>
                <textarea
                  rows={2}
                  value={preferredLocationsCsv}
                  onChange={(e) => setPreferredLocationsCsv(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Job Categories (comma-separated)
                </label>
                <textarea
                  rows={2}
                  value={preferredCategoriesCsv}
                  onChange={(e) => setPreferredCategoriesCsv(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                />
              </div>
            </div>
          </section>

          {/* Section 2: Official Eligibility Fields */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <div>
              <h2 className="text-base font-semibold">Eligibility & Verification Details</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Used by the Eligibility Engine for Government/PSU/MNC checks. Leave blank if you prefer manual verification.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Highest Qualification</label>
                <input
                  type="text"
                  placeholder="e.g. B.Tech / B.E. / MCA"
                  value={highestQualification}
                  onChange={(e) => setHighestQualification(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Degree Specialization</label>
                <input
                  type="text"
                  placeholder="e.g. Computer Science"
                  value={degreeSpecialization}
                  onChange={(e) => setDegreeSpecialization(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Percentage / CGPA</label>
                <input
                  type="text"
                  placeholder="e.g. 78% or 8.2 CGPA"
                  value={percentageOrCgpa}
                  onChange={(e) => setPercentageOrCgpa(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Graduation Year</label>
                <input
                  type="number"
                  placeholder="e.g. 2016"
                  value={graduationYear}
                  onChange={(e) => setGraduationYear(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Date of Birth</label>
                <input
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                >
                  <option value="">Not specified</option>
                  <option value="General">General / UR</option>
                  <option value="OBC">OBC</option>
                  <option value="EWS">EWS</option>
                  <option value="SC">SC</option>
                  <option value="ST">ST</option>
                  <option value="PwBD">PwBD</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Expected Salary Min (INR)</label>
                <input
                  type="number"
                  value={expectedSalaryMin}
                  onChange={(e) => setExpectedSalaryMin(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Expected Salary Max (INR)</label>
                <input
                  type="number"
                  value={expectedSalaryMax}
                  onChange={(e) => setExpectedSalaryMax(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  Certifications (comma-separated)
                </label>
                <input
                  type="text"
                  placeholder="e.g. AWS Solutions Architect"
                  value={certificationsCsv}
                  onChange={(e) => setCertificationsCsv(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                />
              </div>
            </div>
          </section>

          {/* Section 3: Skills Manager */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="text-base font-semibold">Skills ({skills.length})</h2>
            <div className="flex flex-wrap gap-2">
              {skills.map((s) => {
                const name = s.skill_name || s.skillName || '';
                return (
                  <span
                    key={`${s.category}-${name}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-3 py-1 text-xs font-medium"
                  >
                    <span className="text-[10px] uppercase tracking-wider text-indigo-500">
                      {s.category}
                    </span>
                    <span>{name}</span>
                    <button
                      type="button"
                      onClick={() => removeSkill(name)}
                      className="text-slate-400 hover:text-rose-500"
                      aria-label={`Remove ${name}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                );
              })}
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              <input
                type="text"
                placeholder="Add skill (e.g. Next.js)"
                value={newSkillName}
                onChange={(e) => setNewSkillName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addSkill();
                  }
                }}
                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />
              <select
                value={newSkillCategory}
                onChange={(e) => setNewSkillCategory(e.target.value as UserSkill['category'])}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
              >
                <option value="primary">Primary</option>
                <option value="additional">Additional</option>
                <option value="ai">AI / GenAI</option>
                <option value="cloud">Cloud / DevOps</option>
                <option value="other">Other</option>
              </select>
              <button
                type="button"
                onClick={addSkill}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Plus className="h-4 w-4" />
                Add
              </button>
            </div>
          </section>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </div>
        </form>
      )}
    </DashboardShell>
  );
}
