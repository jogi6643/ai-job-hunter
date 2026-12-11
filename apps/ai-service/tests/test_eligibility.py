from fastapi.testclient import TestClient
from app.main import app
from app.services.eligibility_engine import check_eligibility
from app.services.job_parser import parse_job_text

client = TestClient(app)


def test_parse_job_does_not_invent_missing_fields():
    parsed = parse_job_text(
        title="Specialist Officer (IT)",
        organization="IBPS",
        job_category="government",
        raw_text="Looking for Node.js and PostgreSQL developer.",
    )
    assert parsed["educational_qualification"] == "Not specified"
    assert parsed["needs_manual_verification"] is True
    assert "Node.js" in parsed["required_skills"]


def test_eligibility_missing_qualification_needs_manual_verification():
    res = check_eligibility(
        profile={"experience_years": 9.0, "highest_qualification": None},
        job_requirements={"educational_qualification": "B.Tech", "needs_manual_verification": False},
        min_experience_years=5.0,
    )
    assert res["eligibility_status"] == "NEEDS_MANUAL_VERIFICATION"


def test_eligibility_ineligible_by_age_even_with_experience():
    res = check_eligibility(
        profile={
            "experience_years": 9.0,
            "highest_qualification": "B.Tech",
            "date_of_birth": "1985-01-01",
        },
        job_requirements={"educational_qualification": "B.Tech", "max_age": 30},
        min_experience_years=5.0,
    )
    assert res["eligibility_status"] == "NOT_ELIGIBLE"


def test_eligibility_passes_when_all_criteria_met():
    res = client.post(
        "/ai/check-eligibility",
        json={
            "profile": {
                "experience_years": 9.0,
                "highest_qualification": "B.Tech",
                "percentage_or_cgpa": "78%",
                "date_of_birth": "1996-05-10",
            },
            "job_requirements": {
                "educational_qualification": "B.Tech",
                "min_percentage_or_cgpa": "60%",
                "min_age": 21,
                "max_age": 35,
            },
            "min_experience_years": 5.0,
        },
    )
    assert res.status_code == 200
    assert res.json()["eligibility_status"] == "ELIGIBLE"
