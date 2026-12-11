from app.workflows.job_hunter_graph import resume_workflow, start_workflow


def test_workflow_interrupts_for_approval_and_resumes_approved():
    thread_id = "test-thread-approve-1"
    start_res = start_workflow(
        thread_id,
        {
            "thread_id": thread_id,
            "job": {
                "title": "Senior Backend Engineer",
                "organization": "Acme AI",
                "job_category": "private",
                "location": "Remote",
                "is_remote": True,
                "source_url": "https://example.com/job/1",
                "raw_text": "Requires B.Tech, 5+ years experience in Node.js, TypeScript, PostgreSQL.",
            },
            "profile": {
                "experience_years": 9.0,
                "highest_qualification": "B.Tech",
                "preferred_roles": ["Senior Backend Engineer"],
                "preferred_locations": ["Remote"],
                "preferred_categories": ["private"],
            },
            "candidate_skills": ["Node.js", "TypeScript", "PostgreSQL"],
        },
    )
    assert start_res["status"] == "waiting_approval"
    assert start_res["interrupt"]["type"] == "application_approval_required"

    resumed = resume_workflow(thread_id, "approved", "Looks great")
    assert resumed["status"] == "completed"
    assert resumed["state"]["tracking_status"] == "manual_handoff"
    assert resumed["state"]["submission_result"]["handoff_mode"] == "manual_portal_handoff"


def test_workflow_user_rejection_blocks_submission():
    thread_id = "test-thread-reject-1"
    start_res = start_workflow(
        thread_id,
        {
            "thread_id": thread_id,
            "job": {
                "title": "AI Engineer",
                "organization": "Example Corp",
                "job_category": "private",
                "location": "Remote",
                "is_remote": True,
                "source_url": "https://example.com/job/2",
                "raw_text": "Requires B.Tech and Python, FastAPI.",
            },
            "profile": {
                "experience_years": 9.0,
                "highest_qualification": "B.Tech",
                "preferred_roles": ["AI Engineer"],
                "preferred_locations": ["Remote"],
                "preferred_categories": ["private"],
            },
            "candidate_skills": ["Python", "FastAPI"],
        },
    )
    assert start_res["status"] == "waiting_approval"

    resumed = resume_workflow(thread_id, "rejected", "Not interested")
    assert resumed["status"] == "completed"
    assert resumed["state"]["tracking_status"] == "rejected_by_user"
    assert "submission_result" not in resumed["state"]


def test_workflow_routes_ineligible_to_recommendation():
    thread_id = "test-thread-ineligible-1"
    res = start_workflow(
        thread_id,
        {
            "thread_id": thread_id,
            "job": {
                "title": "Junior Officer",
                "organization": "Govt Bank",
                "job_category": "banking",
                "source_url": "https://example.gov.in/1",
                "raw_text": "Requires B.Tech, maximum age 25 years.",
            },
            "profile": {
                "experience_years": 9.0,
                "highest_qualification": "B.Tech",
                "date_of_birth": "1988-01-01",
            },
            "candidate_skills": ["Node.js"],
        },
    )
    assert res["status"] == "completed"
    assert res["current_node"] == "recommendation"
    assert res["state"]["tracking_status"] == "not_applied_recommended_skip"
