import re
from typing import Any
from app.services.resume_parser import KNOWN_SKILLS, sanitize_untrusted_text


def _extract_qualification(text: str) -> str:
    patterns = [
        r"(b\.?tech|b\.?e\.?|m\.?tech|m\.?e\.?|mca|bca|b\.?sc|m\.?sc|mba|graduate|bachelor'?s\s+degree|master'?s\s+degree|diploma)",
    ]
    found: list[str] = []
    for p in patterns:
        for m in re.finditer(p, text, flags=re.IGNORECASE):
            val = m.group(0).strip()
            if val.lower() not in {f.lower() for f in found}:
                found.append(val)
    return ", ".join(found) if found else "Not specified"


def _extract_percentage(text: str) -> str | None:
    m = re.search(r"(?:minimum|min\.?|at\s+least)?\s*(\d{2}(?:\.\d+)?)\s*%\s*(?:marks|aggregate)?", text, re.IGNORECASE)
    if m:
        return f"{m.group(1)}%"
    m_cgpa = re.search(r"(\d(?:\.\d+)?)\s*cgpa", text, re.IGNORECASE)
    if m_cgpa:
        return f"{m_cgpa.group(1)} CGPA"
    return None


def _extract_age_limits(text: str) -> tuple[int | None, int | None]:
    min_age = None
    max_age = None
    m_range = re.search(r"age\s*(?:limit)?\s*[:\-]?\s*(\d{2})\s*(?:to|\-|–)\s*(\d{2})\s*years", text, re.IGNORECASE)
    if m_range:
        return int(m_range.group(1)), int(m_range.group(2))
    m_max = re.search(r"(?:maximum|max\.?|upper)\s*age\s*(?:limit)?\s*[:\-]?\s*(\d{2})\s*years", text, re.IGNORECASE)
    if m_max:
        max_age = int(m_max.group(1))
    m_min = re.search(r"(?:minimum|min\.?|lower)\s*age\s*(?:limit)?\s*[:\-]?\s*(\d{2})\s*years", text, re.IGNORECASE)
    if m_min:
        min_age = int(m_min.group(1))
    return min_age, max_age


def _extract_experience_range(text: str) -> tuple[float | None, float | None]:
    m_range = re.search(r"(\d+(?:\.\d+)?)\s*(?:to|\-|–)\s*(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)", text, re.IGNORECASE)
    if m_range:
        return float(m_range.group(1)), float(m_range.group(2))
    m_min = re.search(r"(?:minimum|min\.?|at\s+least)?\s*(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)\s+(?:of\s+)?experience", text, re.IGNORECASE)
    if m_min:
        return float(m_min.group(1)), None
    return None, None


def parse_job_text(
    *,
    title: str,
    organization: str,
    job_category: str,
    raw_text: str,
    location: str | None = None,
    salary_display: str | None = None,
    opening_date: str | None = None,
    closing_date: str | None = None,
    official_notification_url: str | None = None,
    application_url: str | None = None,
) -> dict[str, Any]:
    """Parse untrusted job description/notice text without inventing missing requirements."""
    safe_text = sanitize_untrusted_text(raw_text)
    lower = safe_text.lower()

    skills: list[str] = []
    for skill in KNOWN_SKILLS:
        pattern = r"(?<!\w)" + re.escape(skill.lower()) + r"(?!\w)"
        if re.search(pattern, lower):
            skills.append(skill)

    qualification = _extract_qualification(safe_text)
    min_pct = _extract_percentage(safe_text)
    min_age, max_age = _extract_age_limits(safe_text)
    min_exp, max_exp = _extract_experience_range(safe_text)

    fee_match = re.search(r"(?:application\s+fee|fee)\s*[:\-]?\s*(rs\.?\s*\d+[\d,]*|₹\s*\d+[\d,]*|nil|no\s+fee)", safe_text, re.IGNORECASE)
    application_fee = fee_match.group(1).strip() if fee_match else "Not specified"

    is_gov = job_category in {"government", "banking", "psu", "state_govt"}
    needs_manual = is_gov and (qualification == "Not specified" or (max_age is None and min_exp is None))

    return {
        "job_title": title,
        "organization": organization,
        "job_category": job_category,
        "department": "Not specified",
        "location": location or "Not specified",
        "salary_display": salary_display or "Not specified",
        "min_experience_years": min_exp,
        "max_experience_years": max_exp,
        "educational_qualification": qualification,
        "degree_specialization": "Not specified",
        "min_percentage_or_cgpa": min_pct,
        "required_skills": skills,
        "preferred_skills": [],
        "min_age": min_age,
        "max_age": max_age,
        "category_eligibility": {},
        "opening_date": opening_date,
        "closing_date": closing_date,
        "application_fee": application_fee,
        "official_notification_url": official_notification_url,
        "application_url": application_url,
        "mandatory_certifications": [],
        "other_conditions": [],
        "needs_manual_verification": needs_manual,
    }
