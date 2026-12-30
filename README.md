# OpsLedger frontend

React, TypeScript, Vite and Tailwind CSS console for the OpsLedger customer support agent.
All data, decisions and refunds come from the separate Python FastAPI backend.

## Run locally

```sh
cp .env.example .env.local   # set VITE_API_BASE_URL
bun install
bun run dev                  # http://localhost:8080
bun run test
```

## Deploy as a Render Static Site

| Setting              | Value                                                |
| -------------------- | ---------------------------------------------------- |
| Root directory       | leave empty (repository root)                        |
| Build command        | `bun install && bun run build:static`                |
| Publish directory    | `dist/client`                                        |
| Environment variable | `VITE_API_BASE_URL` = URL of the FastAPI Web Service |

The address is read at build time, so redeploy after changing it. It is public: never put
secrets in a `VITE_` variable. Put the Python code in `backend/` and set that folder as the
root directory of the Render Web Service.

## Backend contract

Schemas live in `src/types/opsledger.ts`. Responses that do not match are shown as errors.
FastAPI must allow this site's origin through `CORSMiddleware`, with the `Content-Type`
header and the GET and POST methods.

| Endpoint                                         | Response                                                                |
| ------------------------------------------------ | ----------------------------------------------------------------------- |
| `GET /health`                                    | `{ "status": "ok", "chaos_enabled": false }` (both optional)            |
| `POST /api/chat`                                 | `{ session_id, response, citations[], tools_used[], pending_approval }` |
| `GET /api/orders`                                | `[{ order_id, customer, order_amount, order_status, shipment_status }]` |
| `GET /api/refunds`                               | `[{ order_id, refund_amount, refund_status }]`                          |
| `POST /api/approvals/{id}/confirm` and `/cancel` | `{ "status": "success", "message": "..." }`                             |
| `POST /api/chaos/toggle`                         | `{ "enabled": true, "message": "..." }`                                 |

- Amounts are JSON numbers. FastAPI serialises `Decimal` as a string, so convert to `float`.
- Add an optional `currency` code such as `"INR"` to orders, refunds and approvals to show it.
- Tool statuses: `success`, `failed`, `pending`, `skipped`.
- Approval statuses: `success`, `cancelled`, `failed`, `pending`. `message` is shown as is.
- Return errors as non-2xx with FastAPI's usual `detail`.
- Confirm must be idempotent per `approval_id`: a user may retry after a timeout.

Preset messages are in `src/lib/scenarios.ts` and refer to order `ORD-001`.
