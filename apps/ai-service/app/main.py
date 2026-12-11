from typing import Any
from fastapi import FastAPI, File, HTTPException, UploadFile
from pydantic import BaseModel
from app.services.eligibility_engine import check_eligibility
from app.services.job_parser import parse_job_text
from app.services.llm_provider import generate_embedding
from app.services.matching_engine import compute_hybrid_match, explain_match_with_llm
from app.services.resume_parser import extract_text_from_bytes, parse_resume_text
from app.workflows.job_hunter_graph import resume_workflow, start_workflow

app = FastAPI(
    title="AI Job Hunter - AI Service",
    version="0.1.0",
    description="FastAPI + LangChain + LangGraph AI microservice",
)


class ParseResumeTextRequest(BaseModel):
    text: str


@app.get("/health")
def health():
    return {"status": "ok", "service": "ai-job-hunter-ai-service"}


@app.post("/ai/parse-resume")
async def parse_resume(file: UploadFile = File(...)):
    if not file.filename:
        raise HTTPException(status_code=400, detail="Filename is required")
    ext = file.filename.lower().rsplit(".", 1)[-1] if "." in file.filename else ""
    if ext not in {"pdf", "docx"}:
        raise HTTPException(status_code=400, detail="Only PDF and DOCX files are supported")

    content = await file.read()
    if len(content) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="File size exceeds 10 MB limit")

    try:
        extracted_text = extract_text_from_bytes(content, file.filename)
        parsed = parse_resume_text(extracted_text)
        return {
            "filename": file.filename,
            "extracted_text": extracted_text,
            "parsed_data": parsed,
        }
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/ai/parse-resume-text")
def parse_resume_from_text(payload: ParseResumeTextRequest):
    parsed = parse_resume_text(payload.text)
    return {"parsed_data": parsed}


class ParseJobRequest(BaseModel):
    title: str
    organization: str
    job_category: str = "private"
    raw_text: str
    location: str | None = None
    salary_display: str | None = None
    opening_date: str | None = None
    closing_date: str | None = None
    official_notification_url: str | None = None
    application_url: str | None = None


class CheckEligibilityRequest(BaseModel):
    profile: dict[str, Any]
    job_requirements: dict[str, Any]
    min_experience_years: float | None = None
    max_experience_years: float | None = None
    source_reference: str | None = None


@app.post("/ai/parse-job")
def parse_job_endpoint(payload: ParseJobRequest):
    parsed = parse_job_text(
        title=payload.title,
        organization=payload.organization,
        job_category=payload.job_category,
        raw_text=payload.raw_text,
        location=payload.location,
        salary_display=payload.salary_display,
        opening_date=payload.opening_date,
        closing_date=payload.closing_date,
        official_notification_url=payload.official_notification_url,
        application_url=payload.application_url,
    )
    return {"parsed_job": parsed}


@app.post("/ai/check-eligibility")
def check_eligibility_endpoint(payload: CheckEligibilityRequest):
    result = check_eligibility(
        profile=payload.profile,
        job_requirements=payload.job_requirements,
        min_experience_years=payload.min_experience_years,
        max_experience_years=payload.max_experience_years,
        source_reference=payload.source_reference,
    )
    return result


class MatchJobRequest(BaseModel):
    profile: dict[str, Any]
    candidate_skills: list[str]
    job: dict[str, Any]
    required_skills: list[str] = []
    eligibility_status: str = "NEEDS_MANUAL_VERIFICATION"
    weights: dict[str, float] | None = None
    ai_config: dict[str, Any] = {}


@app.post("/ai/match-job")
async def match_job_endpoint(payload: MatchJobRequest):
    match_res = compute_hybrid_match(
        profile=payload.profile,
        candidate_skills=payload.candidate_skills,
        job=payload.job,
        required_skills=payload.required_skills,
        eligibility_status=payload.eligibility_status,
        weights=payload.weights,
    )
    llm_res = await explain_match_with_llm(
        job_title=payload.job.get("title", "Unknown Role"),
        organization=payload.job.get("organization", "Unknown Org"),
        match_result=match_res,
        eligibility_status=payload.eligibility_status,
        provider=payload.ai_config.get("provider"),
        model=payload.ai_config.get("model"),
        temperature=float(payload.ai_config.get("temperature", 0.2)),
        max_tokens=int(payload.ai_config.get("max_tokens", 300)),
    )
    return {
        "match": match_res,
        "llm_explanation": llm_res["text"],
        "provider_used": llm_res["provider_used"],
        "model_used": llm_res["model_used"],
    }


class EmbedRequest(BaseModel):
    text: str
    provider: str | None = None


@app.post("/ai/embed")
async def embed_endpoint(payload: EmbedRequest):
    vec = await generate_embedding(payload.text, provider=payload.provider)
    return {"embedding": vec, "dimensions": len(vec) if vec else 0}


class WorkflowStartRequest(BaseModel):
    thread_id: str
    job: dict[str, Any]
    profile: dict[str, Any] = {}
    resume_text: str = ""
    candidate_skills: list[str] = []


class WorkflowResumeRequest(BaseModel):
    thread_id: str
    decision: str
    notes: str = ""


@app.post("/ai/workflow/start")
def workflow_start_endpoint(payload: WorkflowStartRequest):
    return start_workflow(
        payload.thread_id,
        {
            "thread_id": payload.thread_id,
            "job": payload.job,
            "profile": payload.profile,
            "resume_text": payload.resume_text,
            "candidate_skills": payload.candidate_skills,
        },
    )


@app.post("/ai/workflow/resume")
def workflow_resume_endpoint(payload: WorkflowResumeRequest):
    return resume_workflow(payload.thread_id, payload.decision, payload.notes)


class PrepareApplicationRequest(BaseModel):
    user: dict[str, Any]
    profile: dict[str, Any] = {}
    job: dict[str, Any]
    resume: dict[str, Any] | None = None
    skills: list[str] = []


@app.post("/ai/prepare-application")
def prepare_application_endpoint(payload: PrepareApplicationRequest):
    p = payload.profile
    j = payload.job
    u = payload.user

    missing_info: list[str] = []
    for field in ["highest_qualification", "degree_specialization", "percentage_or_cgpa", "date_of_birth"]:
        if not p.get(field):
            missing_info.append(field)

    form_fields = [
        {"key": "full_name", "label": "Full Name", "required": True},
        {"key": "email", "label": "Email Address", "required": True},
        {"key": "experience_years", "label": "Total Experience (Years)", "required": True},
        {"key": "highest_qualification", "label": "Highest Qualification", "required": True},
        {"key": "key_skills", "label": "Key Skills", "required": True},
        {"key": "cover_note", "label": "Why are you a strong fit?", "required": False},
    ]

    draft_answers = {
        "full_name": u.get("full_name") or "",
        "email": u.get("email") or "",
        "experience_years": str(p.get("experience_years") or ""),
        "highest_qualification": p.get("highest_qualification") or "",
        "key_skills": ", ".join(payload.skills[:15]),
        "cover_note": (
            f"Applying for {j.get('title', 'this role')} at {j.get('organization', 'your organization')} "
            f"with {p.get('experience_years') or 'relevant'} years of backend & AI engineering experience."
        ),
    }

    checklist = [
        {"item": "Selected Resume (PDF/DOCX)", "ready": bool(payload.resume)},
        {"item": "Government Photo ID", "ready": False},
        {"item": "Degree / Marksheet Certificates", "ready": bool(p.get("highest_qualification"))},
        {"item": "Experience / Relieving Letters", "ready": True},
    ]

    return {
        "form_fields": form_fields,
        "draft_answers": draft_answers,
        "document_checklist": checklist,
        "missing_info": missing_info,
        "official_application_url": j.get("application_url") or j.get("source_url"),
        "security_notice": "Explicit approval required. Complete CAPTCHA, OTP, payment, and legal declarations manually on the official portal.",
    }
