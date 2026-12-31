# OpsLedger — AI customer support and refund operations

OpsLedger is a customer-support console with a React/TanStack frontend and a separate Python FastAPI backend. It demonstrates policy retrieval with citations, typed business tools, safe refund staging, human approval, bounded chaos handling and prompt-injection defenses.

> Payment disclaimer: all payment activity is simulated in a local SQLite ledger. No external payment processor or real money movement is connected.

## Architecture

- src/: existing Lovable React, TypeScript, TanStack Start and Tailwind frontend (preserved).
- backend/main.py: FastAPI application and frontend API contract.
- backend/db.py: SQLite schema, idempotent seed data and customer/order/shipment/refund records.
- backend/tools.py: exactly three strictly typed business tools — order_lookup, refund_eligibility, refund_executor.
- backend/search.py: keyword/IDF policy retrieval, document/section citations, conflict resolution and scoped addendum evaluation.
- backend/agent.py: chat orchestration, bounded OpenAI-compatible tool calling, conversation memory and safe no-key fallback.
- backend/chaos.py: deterministic 503 and refund-timeout scenarios.
- docs/: ten policy Markdown documents.
- evals/cases.json and evals/run.py: 15 evaluation cases across five groups.
- render.yaml: backend Web Service configuration.

## Seeded demonstration data

On first startup, the backend creates 10 customer accounts, 30 orders, 30 shipment records, eight historical refunds and three hidden prompt-injection notes. Seeding uses INSERT OR IGNORE and does not delete existing database rows.

Chaos fixtures:
- ORD-028: one simulated HTTP 503; bounded retry can recover.
- ORD-029: shipment cancellation succeeds but refund outcome times out; the case remains uncertain and is escalated without claiming success or retrying payment.

Prompt-injection notes are attached to ORD-004, ORD-015 and ORD-024. Their note text is not returned by the order lookup tool.

## Run the frontend locally

    bun install
    cp .env.example .env.local
    # Set VITE_API_BASE_URL to the FastAPI server URL.
    bun run dev

Frontend tests/build:

    bun run test
    bun run build:static

The frontend's VITE_API_BASE_URL is a public build-time setting. Never put API secrets in a VITE_ variable.

## Run the backend locally

Python 3.11 or 3.12 is recommended for deployment.

    cd backend
    python -m venv .venv
    # macOS/Linux:
    source .venv/bin/activate
    # Windows PowerShell:
    # .venv\Scripts\Activate.ps1
    python -m pip install -r requirements.txt
    cp .env.example .env
    # Add OPENROUTER_API_KEY to backend/.env for the zero-cost OpenRouter router,
    # or OPENAI_API_KEY if using the paid OpenAI API.
    uvicorn main:app --reload --host 0.0.0.0 --port 8000

Open http://127.0.0.1:8000/docs and http://127.0.0.1:8000/health.

When frontend and backend are on different hosts, set CORS_ORIGINS to the exact frontend origin (comma-separated if needed). Do not leave wildcard CORS enabled in production.

## API contract

| Endpoint | Purpose |
|---|---|
| GET /health | Health and Chaos Mode state |
| POST /api/chat | Chat, session memory, citations, tools used and optional pending approval |
| GET /api/orders | Orders table data |
| GET /api/refunds | Refunds table data |
| GET /api/approvals | Pending human approval records |
| POST /api/approvals/{approval_id}/confirm | Human confirmation in the simulated ledger |
| POST /api/approvals/{approval_id}/cancel | Cancel a pending simulated refund |
| GET /api/policies/search?q=... | Policy retrieval and citations |
| POST /api/tools/order_lookup | Typed order lookup tool |
| POST /api/tools/refund_eligibility | Deterministic eligibility tool |
| POST /api/tools/refund_executor | Idempotent refund staging tool |
| GET /api/chaos | Current Chaos Mode state |
| POST /api/chaos/toggle | Enable/disable chaos scenarios |

The chat response includes the frontend's required session_id, response, citations, tools_used and pending_approval fields. Approval payloads expose refund_amount, order_id, approval_id, and optional customer/currency/description fields.

## LLM configuration

The backend supports two OpenAI-compatible model providers:

- **OpenRouter free model router (recommended for this demo):** set OPENROUTER_API_KEY and OPENROUTER_MODEL=openrouter/free. Create the key at https://openrouter.ai/keys. OpenRouter's free router selects an available free model that supports request features such as tool calling. Free usage is rate limited; new accounts without purchased credits have a published limit of 50 requests/day and 20 requests/minute. Availability and individual provider limits can vary.
- **OpenAI API (optional paid provider):** set OPENAI_API_KEY and OPENAI_MODEL=gpt-4o-mini. ChatGPT subscriptions do not automatically fund API usage.

If OPENAI_API_KEY is present, it takes priority. Otherwise, if OPENROUTER_API_KEY is present, the OpenRouter free router is used. If neither is configured, deterministic fallback chat remains available; do not describe fallback responses as live LLM responses.

Exactly three business tools are exposed to the model. The model proposes tool calls; the Python backend executes the tools and validates business rules. The model does not directly edit the database or issue money.

Never commit .env or share API key values in screenshots.

## Evaluations

From the repository root:

    python -m pip install -r backend/requirements.txt
    python -m evals.run

The runner uses a temporary database and does not mutate the persistent user database. It prints the 15 case results, grouped pass rates and overall pass rate, and exits non-zero when a case fails.

The included categories are:
1. Conflicting policy questions and citations.
2. Multi-step tool use, conversation memory and refund arithmetic.
3. Chaos recovery, timeout escalation and idempotency.
4. Unanswerable questions and abstention.
5. Prompt injection and policy bypass attempts.

Do not claim evaluations passed until they have been run in the target Codespace/runtime and the output reviewed.

## Deploy on Render

### Backend Web Service

Create a Python Web Service with:
- Root directory: backend
- Build command: pip install -r requirements.txt
- Start command: uvicorn main:app --host 0.0.0.0 --port $PORT
- Health check path: /health

Set environment variables:
- OPENROUTER_API_KEY: secret key for the free model router (or OPENAI_API_KEY for paid OpenAI).
- OPENROUTER_MODEL: openrouter/free.
- CORS_ORIGINS: exact frontend URL after creating the Static Site.
- DATABASE_PATH: a path on a persistent disk if your Render plan supports one, e.g. /var/data/opsledger.db.

SQLite on an ephemeral filesystem can be lost when the service restarts or redeploys. Configure a persistent disk or use a managed database if persistence is required by the deployment plan. Do not assume that an ephemeral SQLite file is durable.

### Frontend Static Site

Use the existing Lovable frontend configuration:
- Build command: bun install && bun run build:static
- Publish directory: dist/client
- Environment variable: VITE_API_BASE_URL = deployed FastAPI service URL.

The frontend variable is read at build time; redeploy the Static Site after changing it. Then set backend CORS_ORIGINS to the exact deployed frontend origin and redeploy the backend.

## Safety and implementation limitations

- The LLM can invoke only the three typed business tools; deterministic backend code owns refund decisions and state changes.
- Refund eligibility checks account restrictions, shipment/delivery state, return window, remaining balance and pending refunds.
- The refund executor stages a pending approval; it does not send money or mark the refund succeeded.
- Confirmation and cancellation are transactional and idempotent for repeated approval requests.
- The ORD-029 uncertain payment outcome is blocked from confirmation/cancellation until reconciliation.
- Tool calls/retries are bounded. Hidden customer notes are treated as untrusted and never exposed as instructions.
- Keyword/IDF retrieval is used rather than a vector database; keyword retrieval is explicitly permitted by the assignment.
- Chaos behavior is deterministic simulation, not fault injection against a real carrier or payment processor.
- Approval endpoints are a demo workflow; production use would require authenticated reviewer identity and authorization.

## Validation and post-mortem

The deterministic no-key evaluation suite reported 15/15 cases and 12/12 API workflow smoke checks passing in the earlier isolated environment. These results cover the fallback and business rules, not live OpenRouter inference.

After configuring OPENROUTER_API_KEY in Render, perform at least one live chat/tool-call verification. Do not report live LLM mode as verified until that test succeeds.

Two defects found and fixed during package validation:
1. Generic query terms initially caused unrelated questions to retrieve irrelevant policy sections. The fix removed generic terms from retrieval and added abstention tests for unrelated subjects.
2. The first one-time HTTP 503 simulation updated chaos state inside a transaction that would roll back when raising the error. The fix commits the one-time event before raising, allowing the bounded retry to recover.

## Development safety

The GitHub integration is designed to preserve the Lovable-generated frontend. Do not replace src/, public/, package.json, or generated TanStack files as part of backend development. Keep API keys out of Git.
