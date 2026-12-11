from datetime import datetime, timezone
from typing import Any, Literal, TypedDict
from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, interrupt

from app.services.eligibility_engine import check_eligibility
from app.services.job_parser import parse_job_text
from app.services.matching_engine import compute_hybrid_match
from app.services.resume_parser import parse_resume_text


class JobHunterState(TypedDict, total=False):
    thread_id: str
    job: dict[str, Any]
    profile: dict[str, Any]
    resume_text: str
    candidate_skills: list[str]
    parsed_job: dict[str, Any]
    parsed_resume: dict[str, Any]
    eligibility: dict[str, Any]
    match: dict[str, Any]
    route_decision: Literal["proceed", "recommend_only"]
    recommendation_note: str
    notification_payload: dict[str, Any]
    application_draft: dict[str, Any]
    approval_decision: Literal["approved", "rejected", "pending"]
    approval_notes: str
    submission_result: dict[str, Any]
    tracking_status: str
    execution_logs: list[dict[str, Any]]
    current_node: str


def _log(state: JobHunterState, node: str, message: str) -> list[dict[str, Any]]:
    logs = list(state.get("execution_logs") or [])
    logs.append({
        "node": node,
        "message": message,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    })
    return logs


def job_discovery_node(state: JobHunterState) -> JobHunterState:
    job = state.get("job") or {}
    return {
        "current_node": "job_discovery",
        "execution_logs": _log(
            state,
            "job_discovery",
            f"Discovered job '{job.get('title', 'Unknown')}' from '{job.get('organization', 'Unknown')}'.",
        ),
    }


def job_parsing_node(state: JobHunterState) -> JobHunterState:
    job = state.get("job") or {}
    parsed = parse_job_text(
        title=job.get("title", "Unknown"),
        organization=job.get("organization", "Unknown"),
        job_category=job.get("job_category", "private"),
        raw_text=job.get("raw_text") or job.get("title", ""),
        location=job.get("location"),
        salary_display=job.get("salary_display"),
        opening_date=job.get("opening_date"),
        closing_date=job.get("closing_date"),
        official_notification_url=job.get("official_notification_url"),
        application_url=job.get("application_url"),
    )
    return {
        "current_node": "job_parsing",
        "parsed_job": parsed,
        "execution_logs": _log(
            state,
            "job_parsing",
            f"Parsed job requirements (qualification='{parsed.get('educational_qualification')}').",
        ),
    }


def resume_analysis_node(state: JobHunterState) -> JobHunterState:
    resume_text = state.get("resume_text") or ""
    parsed_resume = parse_resume_text(resume_text) if resume_text else {"skills": []}
    merged_skills = list(
        dict.fromkeys([*(state.get("candidate_skills") or []), *(parsed_resume.get("skills") or [])])
    )
    return {
        "current_node": "resume_analysis",
        "parsed_resume": parsed_resume,
        "candidate_skills": merged_skills,
        "execution_logs": _log(
            state,
            "resume_analysis",
            f"Analyzed candidate skills ({len(merged_skills)} total skills).",
        ),
    }


def eligibility_checker_node(state: JobHunterState) -> JobHunterState:
    parsed_job = state.get("parsed_job") or {}
    profile = state.get("profile") or {}
    job = state.get("job") or {}
    ref = job.get("official_notification_url") or job.get("source_url") or "Official notification"

    elig = check_eligibility(
        profile=profile,
        job_requirements=parsed_job,
        min_experience_years=parsed_job.get("min_experience_years"),
        max_experience_years=parsed_job.get("max_experience_years"),
        source_reference=ref,
    )
    return {
        "current_node": "eligibility_checker",
        "eligibility": elig,
        "execution_logs": _log(
            state,
            "eligibility_checker",
            f"Eligibility status: {elig['eligibility_status']}.",
        ),
    }


def job_matching_node(state: JobHunterState) -> JobHunterState:
    parsed_job = state.get("parsed_job") or {}
    elig = state.get("eligibility") or {}
    match_res = compute_hybrid_match(
        profile=state.get("profile") or {},
        candidate_skills=state.get("candidate_skills") or [],
        job={**(state.get("job") or {}), **parsed_job},
        required_skills=parsed_job.get("required_skills") or [],
        eligibility_status=elig.get("eligibility_status", "NEEDS_MANUAL_VERIFICATION"),
    )
    return {
        "current_node": "job_matching",
        "match": match_res,
        "execution_logs": _log(
            state,
            "job_matching",
            f"Computed hybrid match score: {match_res['overall_score']}/100.",
        ),
    }


def decision_router_node(state: JobHunterState) -> JobHunterState:
    elig_status = (state.get("eligibility") or {}).get("eligibility_status", "NEEDS_MANUAL_VERIFICATION")
    score = float((state.get("match") or {}).get("overall_score", 0))

    if elig_status == "NOT_ELIGIBLE" or score < 50:
        decision: Literal["proceed", "recommend_only"] = "recommend_only"
    else:
        decision = "proceed"

    return {
        "current_node": "decision_router",
        "route_decision": decision,
        "execution_logs": _log(
            state,
            "decision_router",
            f"Routed as '{decision}' (eligibility={elig_status}, score={score}).",
        ),
    }


def recommendation_node(state: JobHunterState) -> JobHunterState:
    match_res = state.get("match") or {}
    note = match_res.get("recommended_action") or "Review missing criteria or skip."
    return {
        "current_node": "recommendation",
        "recommendation_note": note,
        "tracking_status": "not_applied_recommended_skip",
        "execution_logs": _log(state, "recommendation", f"Recommendation: {note}"),
    }


def notification_node(state: JobHunterState) -> JobHunterState:
    job = state.get("job") or {}
    score = (state.get("match") or {}).get("overall_score", 0)
    payload = {
        "title": f"Matched Job ({score}/100): {job.get('title', 'Job')}",
        "organization": job.get("organization"),
        "score": score,
        "eligibility_status": (state.get("eligibility") or {}).get("eligibility_status"),
    }
    return {
        "current_node": "notification",
        "notification_payload": payload,
        "execution_logs": _log(state, "notification", f"Prepared alert: {payload['title']}"),
    }


def application_preparation_node(state: JobHunterState) -> JobHunterState:
    job = state.get("job") or {}
    profile = state.get("profile") or {}
    missing_info: list[str] = []
    for field in ["highest_qualification", "date_of_birth", "percentage_or_cgpa"]:
        if not profile.get(field):
            missing_info.append(field)

    draft = {
        "job_title": job.get("title"),
        "organization": job.get("organization"),
        "official_application_url": job.get("application_url") or job.get("source_url"),
        "candidate_experience_years": profile.get("experience_years"),
        "candidate_qualification": profile.get("highest_qualification") or "Missing",
        "document_checklist": ["Primary Resume (PDF/DOCX)", "Government ID", "Qualification Certificates"],
        "missing_info": missing_info,
    }
    return {
        "current_node": "application_preparation",
        "application_draft": draft,
        "approval_decision": "pending",
        "execution_logs": _log(
            state,
            "application_preparation",
            f"Prepared application draft (missing_info={len(missing_info)} fields).",
        ),
    }


def human_approval_node(state: JobHunterState) -> JobHunterState:
    """Pause execution via LangGraph interrupt() until user explicitly approves or rejects."""
    human_response = interrupt({
        "type": "application_approval_required",
        "job_title": (state.get("job") or {}).get("title"),
        "application_draft": state.get("application_draft"),
    })
    decision = "approved" if (human_response or {}).get("decision") == "approved" else "rejected"
    notes = (human_response or {}).get("notes", "")
    return {
        "current_node": "human_approval",
        "approval_decision": decision,
        "approval_notes": notes,
        "execution_logs": _log(state, "human_approval", f"User decision: {decision}."),
    }


def application_submission_node(state: JobHunterState) -> JobHunterState:
    if state.get("approval_decision") != "approved":
        return {
            "current_node": "application_submission",
            "submission_result": {"submitted": False, "reason": "Not approved"},
            "execution_logs": _log(state, "application_submission", "Blocked submission: not approved."),
        }

    draft = state.get("application_draft") or {}
    result = {
        "submitted": False,
        "handoff_mode": "manual_portal_handoff",
        "official_application_url": draft.get("official_application_url"),
        "message": "Approved by user. Ready for official portal submission (manual completion for CAPTCHA/OTP/payment).",
    }
    return {
        "current_node": "application_submission",
        "submission_result": result,
        "execution_logs": _log(state, "application_submission", "Completed approved handoff."),
    }


def application_tracking_node(state: JobHunterState) -> JobHunterState:
    decision = state.get("approval_decision", "rejected")
    tracking = "manual_handoff" if decision == "approved" else "rejected_by_user"
    return {
        "current_node": "application_tracking",
        "tracking_status": tracking,
        "execution_logs": _log(state, "application_tracking", f"Final tracking status: {tracking}."),
    }


def _route_after_decision(state: JobHunterState) -> str:
    return "notification" if state.get("route_decision") == "proceed" else "recommendation"


def _route_after_approval(state: JobHunterState) -> str:
    return "application_submission" if state.get("approval_decision") == "approved" else "application_tracking"


checkpointer = MemorySaver()


def build_job_hunter_graph():
    builder = StateGraph(JobHunterState)
    builder.add_node("job_discovery", job_discovery_node)
    builder.add_node("job_parsing", job_parsing_node)
    builder.add_node("resume_analysis", resume_analysis_node)
    builder.add_node("eligibility_checker", eligibility_checker_node)
    builder.add_node("job_matching", job_matching_node)
    builder.add_node("decision_router", decision_router_node)
    builder.add_node("recommendation", recommendation_node)
    builder.add_node("notification", notification_node)
    builder.add_node("application_preparation", application_preparation_node)
    builder.add_node("human_approval", human_approval_node)
    builder.add_node("application_submission", application_submission_node)
    builder.add_node("application_tracking", application_tracking_node)

    builder.add_edge(START, "job_discovery")
    builder.add_edge("job_discovery", "job_parsing")
    builder.add_edge("job_parsing", "resume_analysis")
    builder.add_edge("resume_analysis", "eligibility_checker")
    builder.add_edge("eligibility_checker", "job_matching")
    builder.add_edge("job_matching", "decision_router")

    builder.add_conditional_edges(
        "decision_router",
        _route_after_decision,
        {"notification": "notification", "recommendation": "recommendation"},
    )
    builder.add_edge("recommendation", END)

    builder.add_edge("notification", "application_preparation")
    builder.add_edge("application_preparation", "human_approval")

    builder.add_conditional_edges(
        "human_approval",
        _route_after_approval,
        {
            "application_submission": "application_submission",
            "application_tracking": "application_tracking",
        },
    )
    builder.add_edge("application_submission", "application_tracking")
    builder.add_edge("application_tracking", END)

    return builder.compile(checkpointer=checkpointer)


job_hunter_graph = build_job_hunter_graph()


def start_workflow(thread_id: str, initial_state: JobHunterState) -> dict[str, Any]:
    config = {"configurable": {"thread_id": thread_id}}
    result = job_hunter_graph.invoke(initial_state, config=config)
    interrupted = "__interrupt__" in result
    return {
        "thread_id": thread_id,
        "status": "waiting_approval" if interrupted else "completed",
        "current_node": result.get("current_node"),
        "state": {k: v for k, v in result.items() if k != "__interrupt__"},
        "interrupt": result.get("__interrupt__")[0].value if interrupted else None,
    }


def resume_workflow(thread_id: str, decision: str, notes: str = "") -> dict[str, Any]:
    config = {"configurable": {"thread_id": thread_id}}
    result = job_hunter_graph.invoke(
        Command(resume={"decision": decision, "notes": notes}),
        config=config,
    )
    return {
        "thread_id": thread_id,
        "status": "completed",
        "current_node": result.get("current_node"),
        "state": result,
    }
