# TrustGrid

AI-enabled, blockchain-anchored digital trust portal for solar mini-grid operators.
Reference implementation built in five layers: field ingestion, a Node/Express core
platform API on TimescaleDB, a Python/FastAPI AI microservice (forecasting, anomaly
detection, revenue-risk classification, agent segmentation, carbon-readiness scoring,
and LLM-assisted reporting), a Merkle-anchored audit layer, and a role-based React
dashboard.

## Repository layout

```
trustgrid/
  api/            Node.js + Express core platform (REST API, auth, RBAC, Merkle audit)
  ai-service/     Python + FastAPI AI microservice (trained models, LLM reporting)
  dashboard/      React + Vite role-scoped dashboard
  infra/          docker-compose files + Nginx reverse-proxy config
  scripts/        synthetic data generator, cross-service integration smoke test
  .github/        GitHub Actions deploy workflow
```

## Local setup

```
git clone <your-fork-url> trustgrid
cd trustgrid
cp .env.example .env
# edit .env if you want to change ports/secrets, or add a real LLM API key
docker compose -f infra/docker-compose.yml up --build
```

Once it's up:
- API: http://localhost:4000 (health check: `curl http://localhost:4000/health`)
- AI service: http://localhost:8000 (health check: `curl http://localhost:8000/health`)
- Dashboard: http://localhost:5173

Seed demo data:
```
cd api && npm run migrate && npm run seed
python3 scripts/generate_synthetic_data.py   # writes CSVs to scripts/synthetic_data/
```

Demo logins (all roles, password `password123`): `household@trustgrid.demo`,
`agent@trustgrid.demo`, `operator@trustgrid.demo`, `regulator@trustgrid.demo`,
`investor@trustgrid.demo`, `admin@trustgrid.demo`.

## Running the pieces individually (no Docker)

```
# API
cd api && npm install && npm test        # unit/integration tests (pg-mem, no DB needed)
DATABASE_URL=... npm run migrate && npm start

# AI service
cd ai-service && pip install -r requirements.txt
python -m app.models.revenue_risk_train   # trains + saves ai-service/models/*.joblib
python -m app.models.agent_segments_train
python3 tests/test_redaction.py           # the two required redaction tests
python3 tests/test_anomaly.py             # adversarial anomaly-detector tests
uvicorn app.main:app --reload

# Cross-service integration smoke test (starts both services for real, drives
# them over HTTP - this is what Phase 5 of the build prompt asks for)
cd api && node ../scripts/integration_smoke.js

# Dashboard
cd dashboard && npm install && npm run dev
```

## A note on how this build environment differed from a normal machine

This implementation was built and tested inside a sandboxed environment with no
Docker daemon, no local Postgres server, and a slow, high-latency network path to
package registries. Two adaptations follow from that, and both are safe to leave in
place or reverse on a normal machine:

- **Tests run against [pg-mem](https://github.com/oguimbal/pg-mem)** (an in-memory
  Postgres-compatible engine), not a real Postgres/TimescaleDB instance, via
  `test/helpers/testApp.js`. The same migration SQL and the same `createApp()` factory
  run in both cases - only the underlying `pg.Pool` differs. On a real machine with
  Docker, `docker compose up` gives you the real TimescaleDB-backed path end to end.
- **Prophet is used when installed, with a documented fallback** (`app/models/forecasting.py`)
  to a seasonal-decomposition forecaster with the exact same output shape, since
  Prophet's cmdstan backend didn't reliably build in this sandbox. Installing `prophet`
  (already in `requirements.txt`) is enough to switch to it - no code changes needed.

Everything else - the trained SVM/k-means models, the Node API, the AI service's other
endpoints, the redaction logic, the RBAC middleware, and the React dashboard - ran and
was verified for real in this environment, including a live cross-service integration
test (`scripts/integration_smoke.js`) that starts both the Node API and a real uvicorn
AI-service process and drives the full Phase 5 checklist over actual HTTP.

## Deployment

See the original build prompt's Section 7 for the full walkthrough: dashboard to
Vercel, API + AI service + Postgres to an EC2 instance behind Nginx
(`infra/nginx/trustgrid.conf`), using `infra/docker-compose.prod.yml` and the
GitHub Actions workflow in `.github/workflows/deploy.yml` for redeploy-on-push. That
part requires your own AWS/Vercel/GitHub accounts and a domain, so it wasn't run from
this environment - the configs are ready to use as-is.
