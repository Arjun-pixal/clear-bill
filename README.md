# ClearBill

ClearBill is an informational medical-bill auditing assistant built with Angular (W3.CSS), Node.js + Express, MongoDB (Mongoose), and Docker Compose.

> **Disclaimer:** ClearBill is an **informational aid only**. It is not a medical, diagnostic, legal, or billing-advisory service. Always verify findings against your original itemized statement and provider billing office.

## Architecture

```mermaid
flowchart LR
  Client["Angular Client (W3.CSS)"] -->|POST /api/bills/audit| API["Express API Server"]
  API -->|Temp File| Upload["Multer Temp Storage (finally cleanup)"]
  Upload --> Extract["Extraction Adapter (OCR/LLM or DEMO_MODE)"]
  Extract -->|Line Items & Totals| Audit["Deterministic Audit Service (Pure Math & Duplicates)"]
  Audit -->|Sanitized Summary| DB["MongoDB (Mongoose)"]
  Audit -->|Audit Report + Disclaimer| Client
```

## Key Design Principles

- **Privacy & Safety**: Raw patient identifiers and uploaded file contents are never logged. Temporary upload files are always deleted inside a `finally` block.
- **Deterministic Audit**: Arithmetic checks (`quantity * unitPrice`, subtotals, taxes/discounts, grand total) and duplicate line-item detection live in `server/src/services/audit.service.js` as pure functions. LLM output never replaces math verification.
- **`DEMO_MODE` Fallback**: When `DEMO_MODE=true` or when `OCR_API_KEY` / `LLM_API_KEY` are missing, the backend automatically falls back to deterministic sample bill extraction so the app can run locally without external credentials.

## Quick Start

### 1. Docker Compose

```bash
cp server/.env.example server/.env
docker compose up --build
```

- Frontend: `http://localhost:4200`
- Backend API: `http://localhost:5000/api/health`

### 2. Local Development

#### Backend (`server/`)

```bash
cd server
cp .env.example .env
npm install
npm test
npm run dev
```

#### Frontend (`client/`)

```bash
cd client
npm install
npm start
```

## ML Service Integration (`ML_SERVICE_URL`)

The optional Python service in [`ml_service/`](ml_service/app/main.py) exposes `GET /health` and `POST /extract` (returning `{ items, statedTotal, modelVersion, lowConfidenceFields }`).

- Set `ML_SERVICE_URL=http://localhost:8000` (or `http://ml_service:8000` in Docker Compose) in `server/.env` to route live extraction requests to the FastAPI service.
- If `ML_SERVICE_URL` is unset/unreachable or `OCR_API_KEY` / `LLM_API_KEY` are missing, the Express backend automatically falls back to `DEMO_MODE` using `server/src/data/sampleBill.json`, while deterministic math and duplicate verification always remain in `server/src/services/audit.service.js`.
