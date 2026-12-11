import io
import re
from typing import Any
from pypdf import PdfReader
from docx import Document

KNOWN_SKILLS = [
    "Node.js", "JavaScript", "TypeScript", "Express.js", "Next.js", "React",
    "Python", "FastAPI", "Django", "Flask", "REST APIs", "GraphQL",
    "PostgreSQL", "MySQL", "MongoDB", "Redis", "Kafka", "RabbitMQ",
    "LLM", "RAG", "LangChain", "LangGraph", "Agentic AI", "MCP",
    "Embeddings", "Vector Databases", "pgvector", "STT", "TTS", "Voice AI",
    "AWS", "Docker", "Kubernetes", "CI/CD", "Git", "Linux", "Terraform",
    "PyTorch", "TensorFlow", "Scikit-learn", "Pandas", "NumPy",
]

INJECTION_PATTERNS = [
    r"ignore\s+(all\s+)?previous\s+instructions",
    r"system\s+prompt",
    r"override\s+security",
    r"you\s+are\s+now",
]


def sanitize_untrusted_text(text: str) -> str:
    """Strip control characters and neutralize common prompt-injection phrases."""
    cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", " ", text)
    for pattern in INJECTION_PATTERNS:
        cleaned = re.sub(pattern, "[REDACTED_INSTRUCTION]", cleaned, flags=re.IGNORECASE)
    return cleaned.strip()


def extract_text_from_bytes(file_bytes: bytes, filename: str) -> str:
    ext = filename.lower().rsplit(".", 1)[-1] if "." in filename else ""
    if ext == "pdf":
        reader = PdfReader(io.BytesIO(file_bytes))
        pages = [page.extract_text() or "" for page in reader.pages]
        return sanitize_untrusted_text("\n".join(pages))
    if ext == "docx":
        doc = Document(io.BytesIO(file_bytes))
        paragraphs = [p.text for p in doc.paragraphs if p.text.strip()]
        for table in doc.tables:
            for row in table.rows:
                row_text = " | ".join(cell.text.strip() for cell in row.cells if cell.text.strip())
                if row_text:
                    paragraphs.append(row_text)
        return sanitize_untrusted_text("\n".join(paragraphs))
    raise ValueError(f"Unsupported file format: .{ext}. Only PDF and DOCX are supported.")


def _extract_section_lines(text: str, headings: list[str], max_lines: int = 8) -> list[str]:
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    results: list[str] = []
    capturing = False
    stop_headings = {
        "skills", "experience", "work experience", "education",
        "projects", "certifications", "summary", "achievements",
    }

    for line in lines:
        lower = line.lower().rstrip(":")
        if any(h == lower or lower.startswith(h + " ") for h in headings):
            capturing = True
            continue
        if capturing:
            if lower in stop_headings and not any(h == lower for h in headings):
                break
            results.append(line)
            if len(results) >= max_lines:
                break
    return results


def parse_resume_text(text: str) -> dict[str, Any]:
    """Deterministic, reproducible resume parser extracting structured candidate data."""
    safe_text = sanitize_untrusted_text(text)
    lower_text = safe_text.lower()

    skills_found: list[str] = []
    for skill in KNOWN_SKILLS:
        pattern = r"(?<!\w)" + re.escape(skill.lower()) + r"(?!\w)"
        if re.search(pattern, lower_text):
            skills_found.append(skill)

    exp_matches = re.findall(
        r"(\d+(?:\.\d+)?)\+?\s*(?:years?|yrs?)\s+(?:of\s+)?(?:\w+\s+){0,2}experience",
        lower_text,
    )
    experience_years = max((float(x) for x in exp_matches), default=None)

    education = _extract_section_lines(safe_text, ["education", "academic", "qualification"])
    experience = _extract_section_lines(safe_text, ["experience", "work experience", "employment"])
    projects = _extract_section_lines(safe_text, ["projects", "key projects"])
    certifications = _extract_section_lines(safe_text, ["certifications", "certificates", "licenses"])

    return {
        "skills": skills_found,
        "technologies": skills_found,
        "experience_years": experience_years,
        "experience": experience,
        "education": education,
        "projects": projects,
        "certifications": certifications,
        "word_count": len(safe_text.split()),
    }
