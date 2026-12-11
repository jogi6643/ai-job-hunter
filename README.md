# AI Job Hunter Agent

A local-first, production-style **AI Job Hunter Agent** built for discovering, parsing, eligibility-checking, matching, and preparing applications for Government and Private/MNC job opportunities.

## Architecture & Local Ports

| Service | Stack | Local Port |
| --- | --- | --- |
| Frontend Dashboard | Next.js, TypeScript, Tailwind CSS | `http://localhost:3000` |
| Backend API & Workers | Node.js 22 LTS, Express.js, BullMQ | `http://localhost:5000` |
| AI & Agent Service | Python, FastAPI, LangChain, LangGraph | `http://localhost:8000` |
| Local LLM Runtime | Ollama (`llama3.2:3b`, `nomic-embed-text`) | `http://localhost:11434` |
| Database | PostgreSQL + `pgvector` | `localhost:5432` |
| Cache & Queue | Redis | `localhost:6379` |

## Folder Structure

```text
ai-job-bot/
├── apps/
│   ├── web/            # Next.js dashboard (Phase 4+)
│   ├── api/            # Node.js Express API & BullMQ workers (Phase 3+)
│   └── ai-service/     # Python FastAPI, LangChain & LangGraph service (Phase 5+)
├── infra/
│   └── migrations/     # PostgreSQL SQL migrations & Docker Compose (Phase 2+)
├── storage/
│   └── resumes/        # Private local resume storage (gitignored)
├── scripts/
│   └── verify-env.sh   # Local MacBook environment verification script
├── docs/               # Architecture & ER diagrams
├── .env.example        # Environment variable template
├── .gitignore
├── package.json
└── README.md
```

## Phase 1: Environment Verification & Project Setup

### Verified Machine Specs
- **Hardware**: Apple M5, **16 GB RAM**
- **OS**: macOS 26.6.2
- **Node.js**: `v22.23.2` (LTS)
- **Python**: `3.14.7` (Note: `python@3.12` via Homebrew is recommended for full LangGraph/PyTorch wheel compatibility)
- **Docker**: `29.8.2` (start Docker Desktop before Phase 2)
- **Ollama**: `0.33.2` (start Ollama app/service before Phase 8; recommended 16GB RAM model: `llama3.2:3b` + `nomic-embed-text`)

### Quick Start (Phase 1)

1. Copy environment variables:
   ```bash
   cp .env.example .env
   ```
2. Run the environment verification script:
   ```bash
   npm run verify:env
   ```

## Phase 2: PostgreSQL, Redis & Database Schema

- **Docker Compose**: [`infra/docker-compose.yml`](infra/docker-compose.yml) runs `pgvector/pgvector:pg16` (port `5432`) and `redis:7-alpine` (port `6379`).
- **Schema**: [`infra/migrations/001_init_schema.sql`](infra/migrations/001_init_schema.sql) creates 15 normalized tables with UUID primary keys, foreign keys, `JSONB` columns, and `vector(768)` HNSW indexes.
- **Seed Data**: [`infra/migrations/002_seed_data.sql`](infra/migrations/002_seed_data.sql) seeds official Government/Banking/Private job source definitions.
- **ER Diagram**: [`docs/er-diagram.md`](docs/er-diagram.md).

### Commands
```bash
# If ports 5432 or 6379 are already in use on your Mac, either stop those local services
# or override POSTGRES_PORT / REDIS_PORT in .env before running:
npm run db:up
npm run db:migrate
```

## Phase 3: Node.js Backend & Authentication

- **Express + TypeScript API** (`apps/api`):
  - `GET /health` — Checks server, PostgreSQL, and Redis status.
  - `GET /api/docs` & `GET /api/docs.json` — OpenAPI 3.0 / Swagger UI documentation.
  - `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me` — `bcryptjs` password hashing, JWT auth, and audit logging.
  - `GET /api/profile`, `PUT /api/profile` — Editable candidate profile and skills (eligibility fields remain unset until entered by the user).

### Commands
```bash
npm --prefix apps/api install
npm run api:test
npm run api:dev
```

## Phase 4: Next.js Dashboard & Profile Management

- **Next.js + TypeScript + Tailwind CSS** (`apps/web`, port `3000`):
  - Dark & Light theme toggle persisted in `localStorage`.
  - Responsive sidebar covering all 15 dashboard views.
  - `/login` and `/register` pages wired to `/api/auth/*`.
  - `/` Dashboard Overview with 9 live metric cards from `GET /api/dashboard/stats`.
  - `/profile` Editable Profile & Preferences page (experience, preferred roles/locations/categories, qualification, specialization, percentage/CGPA, DOB, category, salary, certifications, and categorized skills).

### Commands
```bash
npm --prefix apps/web install
npm run web:build
npm run web:dev
```

## Phase 5: Resume Upload & Parsing

- **Python FastAPI AI Service** (`apps/ai-service`, port `8000`):
  - `POST /ai/parse-resume` — Extracts text from PDF (`pypdf`) and DOCX (`python-docx`), sanitizes untrusted text against prompt injection, and extracts skills, experience, education, projects, and certifications.
- **Node.js Backend** (`apps/api`):
  - `POST /api/resumes/upload`, `GET /api/resumes`, `PUT /api/resumes/:id`, `DELETE /api/resumes/:id` — Private local storage in `storage/resumes/` + PostgreSQL persistence.
- **Next.js UI** (`apps/web/resumes`): Upload multiple resumes, inspect/edit parsed data, set primary resume, and delete.

## Phase 6: Job Source Connectors & Collection Engine

- **Independent Connectors** (`apps/api/src/connectors/`): `RemotiveConnector` (JSON API), `GovHtmlConnector` (UPSC/SSC/IBPS/SBI/UCO), `RssConnector` (RSS/Atom feeds). Respects CAPTCHA/403 gates (`BlockedSourceError`) and never bypasses protections.
- **Collector & BullMQ Worker**: SHA-256 `content_hash` deduplication, `source_runs` logging, deadline expiry, and 6-hour repeatable BullMQ schedule with retries.
- **Dashboard UI**: `/jobs`, `/jobs/government`, `/jobs/private`, `/jobs/[id]`, and `/sources` with search, filters, pagination, and Manual Import.

## Phase 7: Job Parsing & Eligibility Engine

- **FastAPI** (`apps/ai-service`): `POST /ai/parse-job` (never invents missing requirements) and `POST /ai/check-eligibility` (`ELIGIBLE` / `NOT_ELIGIBLE` / `NEEDS_MANUAL_VERIFICATION` with exact reasons and official notification references).
- **Node.js API** (`apps/api`): `POST /api/jobs/:id/analyze` and `GET /api/eligibility`.
- **Next.js UI** (`apps/web`): `/eligibility` analysis view and **Parse & Check Eligibility** on `/jobs/[id]`.

## Phase 8: AI Matching with Gemini & Llama

- **Model Provider Abstraction** (`apps/ai-service/app/services/llm_provider.py`): Supports Google Gemini API (`gemini-2.5-flash`) and local Ollama (`llama3.2:3b`, `nomic-embed-text`) with automatic fallback.
- **Hybrid Matching Engine** (`apps/ai-service/app/services/matching_engine.py`): Reproducible 0–100 scoring across skills (30%), experience (20%), qualification (20%), role similarity (15%), location (10%), and preferences (5%), plus LLM explanation.
- **Dashboard UI**: `/jobs/matched` and `/settings/ai-models`.

## Phase 9: LangGraph Agent Workflow

- **12-Node LangGraph StateGraph** (`apps/ai-service/app/workflows/job_hunter_graph.py`): `job_discovery` → `job_parsing` → `resume_analysis` → `eligibility_checker` → `job_matching` → `decision_router` → (`recommendation` | `notification` → `application_preparation` → `human_approval` [interrupt] → `application_submission` → `application_tracking`).
- **Node.js & UI**: `/api/agent/run/:jobId`, `/api/agent/resume/:threadId`, `/api/agent/runs`, **Run LangGraph Agent** button on `/jobs/[id]`, and `/logs` System Logs trace viewer.

## Phase 10: Telegram & Email Notifications

- **Notification Service** (`apps/api/src/services/notificationService.ts`): Telegram Bot API + Email SMTP (`nodemailer`), `dedupe_key` duplicate suppression, quiet-hours enforcement, and 2-attempt retry handling.
- **Endpoints & UI**: `GET/PUT /api/notifications/settings`, `POST /api/notifications/test`, `GET /api/notifications`, and `/settings/notifications`.

## Phase 11: Application Preparation & Approval System

- **AI Service**: `POST /ai/prepare-application` builds form fields, user-approved draft answers, document checklist, and missing info.
- **Node.js API**: `GET /api/applications`, `POST /api/applications/prepare`, `PUT /api/applications/:id`, `POST /api/applications/:id/approve` (idempotent, prevents duplicate submissions with `409`), `POST /api/applications/:id/reject`, `POST /api/applications/:id/mark-submitted`.
- **Dashboard UI**: `/applications`, `/approvals`, `/applied`, and **Prepare Application** on `/jobs/[id]`.

## Phase 12: Testing, Docker & Deployment Documentation

- **Dockerfiles**: [`apps/api/Dockerfile`](apps/api/Dockerfile), [`apps/ai-service/Dockerfile`](apps/ai-service/Dockerfile), [`apps/web/Dockerfile`](apps/web/Dockerfile), and [`infra/docker-compose.full.yml`](infra/docker-compose.full.yml).
- **Backups & Unified Tests**: [`scripts/db-backup.sh`](scripts/db-backup.sh) (`npm run db:backup`) and `npm run test:all`.
- **Deployment Guide**: [`docs/deployment.md`](docs/deployment.md).

## Build Roadmap
- [x] **Phase 1**: Environment verification and project setup
- [x] **Phase 2**: PostgreSQL, Redis, and database schema
- [x] **Phase 3**: Node.js backend and authentication
- [x] **Phase 4**: Next.js dashboard and profile management
- [x] **Phase 5**: Resume upload and parsing
- [x] **Phase 6**: Job source connectors and collection engine
- [x] **Phase 7**: Job parsing and eligibility engine
- [x] **Phase 8**: AI matching with Gemini and Llama
- [x] **Phase 9**: LangGraph Agent workflow
- [x] **Phase 10**: Telegram and Email notifications
- [x] **Phase 11**: Application preparation and approval system
- [x] **Phase 12**: Testing, Docker, and deployment documentation
