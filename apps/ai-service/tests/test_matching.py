from fastapi.testclient import TestClient
from app.main import app
from app.services.matching_engine import compute_hybrid_match

client = TestClient(app)


def test_high_match_job_score():
    res = compute_hybrid_match(
        profile={
            "experience_years": 9.0,
            "preferred_roles": ["Senior Backend Engineer", "AI Engineer"],
            "preferred_locations": ["Noida", "Remote"],
            "preferred_categories": ["Private Companies"],
        },
        candidate_skills=["Node.js", "TypeScript", "PostgreSQL", "LangGraph", "Docker"],
        job={
            "title": "Senior Backend Engineer (AI)",
            "organization": "Acme AI",
            "job_category": "private",
            "location": "Remote",
            "is_remote": True,
            "min_experience_years": 5.0,
        },
        required_skills=["Node.js", "TypeScript", "PostgreSQL", "LangGraph"],
        eligibility_status="ELIGIBLE",
    )
    assert res["overall_score"] >= 90.0
    assert res["missing_skills"] == []
    assert "High match" in res["recommended_action"]


def test_ineligible_candidate_gets_zero_qualification_score():
    res = compute_hybrid_match(
        profile={"experience_years": 9.0, "preferred_roles": [], "preferred_locations": [], "preferred_categories": []},
        candidate_skills=["Node.js", "Python"],
        job={"title": "Officer", "organization": "Bank", "job_category": "banking", "location": "Delhi"},
        required_skills=["Node.js"],
        eligibility_status="NOT_ELIGIBLE",
    )
    assert res["qualification_score"] == 0.0
    assert "NOT_ELIGIBLE" in res["recommended_action"]


def test_match_job_endpoint_with_deterministic_fallback():
    res = client.post(
        "/ai/match-job",
        json={
            "profile": {
                "experience_years": 9.0,
                "preferred_roles": ["AI Engineer"],
                "preferred_locations": ["Remote"],
                "preferred_categories": ["private"],
            },
            "candidate_skills": ["Python", "FastAPI", "LangChain"],
            "job": {
                "title": "AI Engineer",
                "organization": "Example Corp",
                "job_category": "private",
                "location": "Remote",
                "is_remote": True,
                "min_experience_years": 4.0,
            },
            "required_skills": ["Python", "FastAPI", "LangGraph"],
            "eligibility_status": "ELIGIBLE",
            "ai_config": {"provider": "gemini", "model": "gemini-2.5-flash"},
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert 0 <= body["match"]["overall_score"] <= 100
    assert "LangGraph" in body["match"]["missing_skills"]
    assert body["llm_explanation"]
