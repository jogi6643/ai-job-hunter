from datetime import date
from typing import Any


def _calculate_age(dob_str: str | None) -> int | None:
    if not dob_str:
        return None
    try:
        dob = date.fromisoformat(dob_str[:10])
        today = date.today()
        return today.year - dob.year - ((today.month, today.day) < (dob.month, dob.day))
    except ValueError:
        return None


def _parse_numeric_pct(val: str | None) -> float | None:
    if not val:
        return None
    digits = ""
    for ch in val:
        if ch.isdigit() or ch == ".":
            digits += ch
        elif digits:
            break
    try:
        num = float(digits)
        # Convert 10-point CGPA roughly if <= 10 and "cgpa" in val.lower()
        if "cgpa" in val.lower() and num <= 10.0:
            return num * 9.5
        return num
    except ValueError:
        return None


def check_eligibility(
    *,
    profile: dict[str, Any],
    job_requirements: dict[str, Any],
    min_experience_years: float | None = None,
    max_experience_years: float | None = None,
    source_reference: str | None = None,
) -> dict[str, Any]:
    """
    Evaluate official recruitment eligibility separately from skill matching.
    Returns: ELIGIBLE | NOT_ELIGIBLE | NEEDS_MANUAL_VERIFICATION
    """
    reasons: list[dict[str, Any]] = []
    has_ineligible = False
    needs_verification = bool(job_requirements.get("needs_manual_verification"))

    ref = source_reference or job_requirements.get("source_reference") or "Official notification"

    # 1. Experience check
    cand_exp = profile.get("experience_years")
    if min_experience_years is not None:
        if cand_exp is None:
            needs_verification = True
            reasons.append({
                "criterion": "Minimum Experience",
                "status": "NEEDS_MANUAL_VERIFICATION",
                "detail": f"Requires {min_experience_years}+ years; candidate experience not set.",
                "reference": ref,
            })
        elif float(cand_exp) < float(min_experience_years):
            has_ineligible = True
            reasons.append({
                "criterion": "Minimum Experience",
                "status": "NOT_ELIGIBLE",
                "detail": f"Requires {min_experience_years}+ years; candidate has {cand_exp} years.",
                "reference": ref,
            })
        else:
            reasons.append({
                "criterion": "Minimum Experience",
                "status": "ELIGIBLE",
                "detail": f"Candidate has {cand_exp} years (requires {min_experience_years}+).",
                "reference": ref,
            })

    if max_experience_years is not None and cand_exp is not None:
        if float(cand_exp) > float(max_experience_years):
            has_ineligible = True
            reasons.append({
                "criterion": "Maximum Experience",
                "status": "NOT_ELIGIBLE",
                "detail": f"Maximum allowed is {max_experience_years} years; candidate has {cand_exp} years.",
                "reference": ref,
            })

    # 2. Age limit check
    min_age = job_requirements.get("min_age")
    max_age = job_requirements.get("max_age")
    cand_age = _calculate_age(profile.get("date_of_birth"))
    if min_age is not None or max_age is not None:
        if cand_age is None:
            needs_verification = True
            reasons.append({
                "criterion": "Age Limit",
                "status": "NEEDS_MANUAL_VERIFICATION",
                "detail": f"Age limit specified ({min_age or 'N/A'}-{max_age or 'N/A'} yrs); candidate DOB not set.",
                "reference": ref,
            })
        else:
            if (min_age is not None and cand_age < int(min_age)) or (max_age is not None and cand_age > int(max_age)):
                has_ineligible = True
                reasons.append({
                    "criterion": "Age Limit",
                    "status": "NOT_ELIGIBLE",
                    "detail": f"Candidate age {cand_age} outside limit ({min_age or 'N/A'}-{max_age or 'N/A'} yrs).",
                    "reference": ref,
                })
            else:
                reasons.append({
                    "criterion": "Age Limit",
                    "status": "ELIGIBLE",
                    "detail": f"Candidate age {cand_age} is within limit ({min_age or 'N/A'}-{max_age or 'N/A'} yrs).",
                    "reference": ref,
                })

    # 3. Educational qualification check
    req_qual = job_requirements.get("educational_qualification")
    cand_qual = profile.get("highest_qualification")
    if req_qual and req_qual != "Not specified":
        if not cand_qual:
            needs_verification = True
            reasons.append({
                "criterion": "Educational Qualification",
                "status": "NEEDS_MANUAL_VERIFICATION",
                "detail": f"Requires '{req_qual}'; candidate qualification not entered in profile.",
                "reference": ref,
            })
        else:
            req_tokens = {t.strip().lower().replace(".", "") for t in req_qual.split(",")}
            cand_norm = cand_qual.lower().replace(".", "")
            if any(tok in cand_norm for tok in req_tokens):
                reasons.append({
                    "criterion": "Educational Qualification",
                    "status": "ELIGIBLE",
                    "detail": f"Candidate qualification '{cand_qual}' matches '{req_qual}'.",
                    "reference": ref,
                })
            else:
                needs_verification = True
                reasons.append({
                    "criterion": "Educational Qualification",
                    "status": "NEEDS_MANUAL_VERIFICATION",
                    "detail": f"Requires '{req_qual}'; candidate listed '{cand_qual}'. Verify equivalency in official notice.",
                    "reference": ref,
                })

    # 4. Minimum percentage / CGPA check
    req_pct_str = job_requirements.get("min_percentage_or_cgpa")
    cand_pct_str = profile.get("percentage_or_cgpa")
    if req_pct_str:
        req_pct = _parse_numeric_pct(req_pct_str)
        cand_pct = _parse_numeric_pct(cand_pct_str)
        if cand_pct is None:
            needs_verification = True
            reasons.append({
                "criterion": "Minimum Percentage / CGPA",
                "status": "NEEDS_MANUAL_VERIFICATION",
                "detail": f"Requires {req_pct_str}; candidate percentage/CGPA not set.",
                "reference": ref,
            })
        elif req_pct is not None and cand_pct < req_pct:
            has_ineligible = True
            reasons.append({
                "criterion": "Minimum Percentage / CGPA",
                "status": "NOT_ELIGIBLE",
                "detail": f"Requires {req_pct_str}; candidate has {cand_pct_str}.",
                "reference": ref,
            })
        else:
            reasons.append({
                "criterion": "Minimum Percentage / CGPA",
                "status": "ELIGIBLE",
                "detail": f"Candidate {cand_pct_str} meets {req_pct_str}.",
                "reference": ref,
            })

    # 5. Mandatory certifications
    mandatory_certs = job_requirements.get("mandatory_certifications") or []
    cand_certs = {c.lower() for c in (profile.get("certifications") or [])}
    for cert in mandatory_certs:
        if cert.lower() not in cand_certs:
            has_ineligible = True
            reasons.append({
                "criterion": "Mandatory Certification",
                "status": "NOT_ELIGIBLE",
                "detail": f"Missing mandatory certification: {cert}.",
                "reference": ref,
            })

    if has_ineligible:
        final_status = "NOT_ELIGIBLE"
    elif needs_verification or not reasons:
        final_status = "NEEDS_MANUAL_VERIFICATION"
        if not reasons:
            reasons.append({
                "criterion": "Official Notification Review",
                "status": "NEEDS_MANUAL_VERIFICATION",
                "detail": "Structured eligibility rules were not specified in notice; review official notification.",
                "reference": ref,
            })
    else:
        final_status = "ELIGIBLE"

    return {
        "eligibility_status": final_status,
        "reasons": reasons,
        "source_reference": ref,
    }
