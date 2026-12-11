import math
from typing import Any
from app.services.llm_provider import generate_llm_text

DEFAULT_WEIGHTS = {
    "skills": 30.0,
    "experience": 20.0,
    "qualification": 20.0,
    "role_similarity": 15.0,
    "location": 10.0,
    "other": 5.0,
}


def cosine_similarity(a: list[float], b: list[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    norm_a = math.sqrt(sum(x * x for x in a))
    norm_b = math.sqrt(sum(y * y for y in b))
    if norm_a == 0 or norm_b == 0:
        return 0.0
    return max(0.0, min(1.0, dot / (norm_a * norm_b)))


def compute_hybrid_match(
    *,
    profile: dict[str, Any],
    candidate_skills: list[str],
    job: dict[str, Any],
    required_skills: list[str],
    eligibility_status: str,
    weights: dict[str, float] | None = None,
    semantic_similarity: float | None = None,
) -> dict[str, Any]:
    """Reproducible, explainable 0-100 hybrid match scoring."""
    w = {**DEFAULT_WEIGHTS, **(weights or {})}

    cand_norm = {s.strip().lower(): s.strip() for s in candidate_skills if s.strip()}
    req_norm = {s.strip().lower(): s.strip() for s in required_skills if s.strip()}

    if req_norm:
        matching = [orig for key, orig in req_norm.items() if key in cand_norm]
        missing = [orig for key, orig in req_norm.items() if key not in cand_norm]
        skills_ratio = len(matching) / len(req_norm)
    else:
        matching = []
        missing = []
        skills_ratio = 0.6  # Neutral when job lists no structured skills

    skills_score = round(skills_ratio * w["skills"], 2)

    # Experience score
    cand_exp = profile.get("experience_years")
    min_exp = job.get("min_experience_years")
    max_exp = job.get("max_experience_years")
    if cand_exp is None:
        exp_ratio = 0.5
        exp_gap = "Candidate experience not specified"
    elif min_exp is not None and float(cand_exp) < float(min_exp):
        diff = float(min_exp) - float(cand_exp)
        exp_ratio = max(0.0, 1.0 - (diff / max(float(min_exp), 1.0)))
        exp_gap = f"Short by {diff:.1f} years"
    elif max_exp is not None and float(cand_exp) > float(max_exp):
        exp_ratio = 0.7
        exp_gap = f"Exceeds max ({max_exp} yrs)"
    else:
        exp_ratio = 1.0
        exp_gap = "Meets experience requirement"
    experience_score = round(exp_ratio * w["experience"], 2)

    # Qualification score
    if eligibility_status == "ELIGIBLE":
        qual_ratio = 1.0
        qual_match = "Eligible"
    elif eligibility_status == "NOT_ELIGIBLE":
        qual_ratio = 0.0
        qual_match = "Not Eligible"
    else:
        qual_ratio = 0.5
        qual_match = "Needs Manual Verification"
    qualification_score = round(qual_ratio * w["qualification"], 2)

    # Role similarity (keyword overlap + optional embedding similarity)
    title_lower = (job.get("title") or "").lower()
    pref_roles = [r.lower() for r in (profile.get("preferred_roles") or [])]
    role_hit = any(
        any(tok in title_lower for tok in role.split() if len(tok) > 2)
        for role in pref_roles
    )
    keyword_role_ratio = 1.0 if role_hit else 0.35
    if semantic_similarity is not None:
        role_ratio = 0.5 * keyword_role_ratio + 0.5 * semantic_similarity
    else:
        role_ratio = keyword_role_ratio
    role_similarity_score = round(role_ratio * w["role_similarity"], 2)

    # Location score
    job_loc = (job.get("location") or "").lower()
    is_remote = bool(job.get("is_remote"))
    pref_locs = [loc.lower() for loc in (profile.get("preferred_locations") or [])]
    if (is_remote and "remote" in pref_locs) or any(loc in job_loc for loc in pref_locs):
        loc_ratio = 1.0
        loc_match = "Matches preferred location"
    elif not job_loc or job_loc == "not specified":
        loc_ratio = 0.5
        loc_match = "Location not specified"
    else:
        loc_ratio = 0.2
        loc_match = f"Outside preferred locations ({job.get('location')})"
    location_score = round(loc_ratio * w["location"], 2)

    # Other preferences (job category)
    job_cat = (job.get("job_category") or "").lower()
    pref_cats = [c.lower() for c in (profile.get("preferred_categories") or [])]
    cat_match = any(job_cat in c or c in job_cat for c in pref_cats)
    other_score = round((1.0 if cat_match else 0.4) * w["other"], 2)

    overall_score = round(
        min(
            100.0,
            skills_score
            + experience_score
            + qualification_score
            + role_similarity_score
            + location_score
            + other_score,
        ),
        2,
    )

    if eligibility_status == "NOT_ELIGIBLE":
        recommended_action = "Skip or review official eligibility notice (marked NOT_ELIGIBLE)."
    elif eligibility_status == "NEEDS_MANUAL_VERIFICATION":
        recommended_action = "Verify official qualification/age criteria before preparing application."
    elif overall_score >= 75:
        recommended_action = "High match — prepare application draft for approval."
    elif overall_score >= 50:
        recommended_action = "Moderate match — review missing skills and decide."
    else:
        recommended_action = "Low match — keep for reference."

    return {
        "overall_score": overall_score,
        "skills_score": skills_score,
        "experience_score": experience_score,
        "qualification_score": qualification_score,
        "role_similarity_score": role_similarity_score,
        "location_score": location_score,
        "other_score": other_score,
        "matching_skills": matching,
        "missing_skills": missing,
        "experience_gap": exp_gap,
        "qualification_match": qual_match,
        "location_match": loc_match,
        "recommended_action": recommended_action,
        "score_breakdown": {
            "weights": w,
            "semantic_similarity": semantic_similarity,
        },
    }


async def explain_match_with_llm(
    *,
    job_title: str,
    organization: str,
    match_result: dict[str, Any],
    eligibility_status: str,
    provider: str | None = None,
    model: str | None = None,
    temperature: float = 0.2,
    max_tokens: int = 300,
) -> dict[str, Any]:
    prompt = (
        f"You are an objective career advisor. Summarize in 3 concise bullet points why the candidate "
        f"scored {match_result['overall_score']}/100 for '{job_title}' at '{organization}'.\n"
        f"Eligibility: {eligibility_status}\n"
        f"Matching skills: {', '.join(match_result['matching_skills']) or 'None'}\n"
        f"Missing skills: {', '.join(match_result['missing_skills']) or 'None'}\n"
        f"Experience: {match_result['experience_gap']}\n"
        f"Location: {match_result['location_match']}\n"
        "Do not invent facts."
    )
    llm_res = await generate_llm_text(
        prompt,
        provider=provider,
        model=model,
        temperature=temperature,
        max_tokens=max_tokens,
    )
    if not llm_res["text"]:
        llm_res["text"] = (
            f"Score: {match_result['overall_score']}/100 ({eligibility_status}). "
            f"Matching skills: {', '.join(match_result['matching_skills']) or 'None'}. "
            f"Missing skills: {', '.join(match_result['missing_skills']) or 'None'}. "
            f"Next action: {match_result['recommended_action']}"
        )
    return llm_res
