# Entity-Relationship Diagram

This diagram documents the 15 normalized PostgreSQL tables (with `pgvector` support) created in `infra/migrations/001_init_schema.sql`.

```mermaid
erDiagram
    users ||--o| user_profiles : "has"
    users ||--o{ resumes : "uploads"
    users ||--o{ user_skills : "lists"
    users ||--o{ job_matches : "receives"
    users ||--o{ notifications : "receives"
    users ||--o{ applications : "submits"
    users ||--o{ application_approvals : "decides"
    users ||--o{ agent_runs : "triggers"
    users ||--o{ audit_logs : "generates"

    job_sources ||--o{ source_runs : "executes"
    job_sources ||--o{ jobs : "discovers"

    jobs ||--o| job_requirements : "defines"
    jobs ||--o{ job_skills : "requires"
    jobs ||--o{ job_matches : "evaluated_in"
    jobs ||--o{ notifications : "referenced_in"
    jobs ||--o{ applications : "targeted_by"
    jobs ||--o{ agent_runs : "processed_by"

    resumes ||--o{ job_matches : "used_for"
    resumes ||--o{ applications : "attached_to"

    applications ||--o{ application_approvals : "requires"
```
