# Deployment & Troubleshooting Guide

## 1. Local Development (MacBook)

### Start Infrastructure
```bash
npm run db:up
npm run db:migrate
```

### Start Services
```bash
# Terminal 1: Python AI Service
npm run ai:dev

# Terminal 2: Node.js API + BullMQ Worker
npm run api:dev

# Terminal 3: Next.js Dashboard
npm run web:dev
```

### Run All Tests
```bash
npm run test:all
```

### Backup Database
```bash
npm run db:backup
```

### Full Docker Stack (Optional)
```bash
docker compose -f infra/docker-compose.full.yml --env-file .env up --build -d
```

---

## 2. Cloud Deployment Architecture (Future)

| Component | Recommended Host | Notes |
| --- | --- | --- |
| **Next.js Frontend (`apps/web`)** | **Vercel** | Root directory `apps/web`; set `NEXT_PUBLIC_API_URL` to your API domain. |
| **Node.js API & BullMQ Worker (`apps/api`)** | **AWS ECS / EC2 / Render / Railway** | Build from `apps/api/Dockerfile`; set `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `AI_SERVICE_URL`. |
| **Python FastAPI & LangGraph (`apps/ai-service`)** | **AWS ECS / Render / Cloud Run** | Build from `apps/ai-service/Dockerfile`; set `AI_PROVIDER=gemini` and `GEMINI_API_KEY` (or hosted Ollama/vLLM URL). |
| **PostgreSQL + `pgvector`** | **Supabase / Neon / AWS RDS** | Enable `pgvector` and `pgcrypto` extensions; run `infra/migrations/001_init_schema.sql` & `002_seed_data.sql`. |
| **Redis** | **Upstash / AWS ElastiCache** | Used by BullMQ and caching. |

---

## 3. MacBook Troubleshooting

1. **Port `5000` returns 403 or `EADDRINUSE`:**
   - macOS AirPlay Receiver uses port `5000`. Either turn it off in **System Settings → General → AirDrop & Handoff → AirPlay Receiver**, or set `API_PORT=5001` and `NEXT_PUBLIC_API_URL=http://localhost:5001` in `.env`.
2. **Port `8000` in use:**
   - Set `AI_SERVICE_PORT=8001` and `AI_SERVICE_URL=http://localhost:8001` in `.env`.
3. **Next.js `Cannot find module './xxx.js'` in `.next/`:**
   - Clear `.next` cache and restart dev server: `rm -rf apps/web/.next && npm run web:dev`.
4. **Local Ollama models for 16GB RAM:**
   - `ollama pull llama3.2:3b && ollama pull nomic-embed-text`
