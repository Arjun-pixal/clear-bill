<div align="center">

<img src="docs/assets/clearbill-hero.jpg" alt="ClearBill Jewellery Hero Banner" width="100%" />

# ClearBill Jewellery

**Verify Every Gram, Rupee, VA%, Making Charge & GST on Your Gold & Silver Bill in Seconds.**

[![Angular 18](https://img.shields.io/badge/Angular-18-dd0031?style=flat-square&logo=angular&logoColor=white)](https://angular.dev)
[![Node.js + Express](https://img.shields.io/badge/Node.js-Express-111827?style=flat-square&logo=express&logoColor=white)](https://expressjs.com)
[![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose-47A248?style=flat-square&logo=mongodb&logoColor=white)](https://www.mongodb.com)
[![FastAPI](https://img.shields.io/badge/Python-FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com)
[![Gemini Vision](https://img.shields.io/badge/AI-Gemini%203.5%20Flash-d97706?style=flat-square&logo=google&logoColor=white)](https://ai.google.dev)
[![Privacy First](https://img.shields.io/badge/Privacy-Temp%20Files%20Deleted-0284c7?style=flat-square)](#privacy--safety)

<img src="docs/assets/clearbill-flow.svg" alt="ClearBill Animated Pipeline Flow" width="100%" />

</div>

> **Informational Aid Only:** Confirm weights, purity (BIS HUID), making charges, and GST with your jeweller. ClearBill does not provide legal, tax, or financial advice.

---

## Why ClearBill?

| Without ClearBill | With ClearBill Jewellery |
| --- | --- |
| Hard to spot stone weight mixed into net weight | Checks `netWeight = grossWeight - stoneWeight` automatically |
| Unclear if `VA%` / making charges are fair | Compares actual VA + making vs. typical `10%` gold / `5%` silver benchmarks |
| Confusing GST splits (`3%` vs `5%` job-work) | Flags `GST_BASE_CHECK`, `SERVICE_TOTAL_MISMATCH`, and `GRAND_TOTAL_MISMATCH` |
| Awkward to question charges at the counter | Generates polite copy-ready questions in **EN \| தமிழ் \| हिन्दी** |
| Hard for elderly family members to read receipts | One-tap **Listen to Summary** voice read-aloud + **WhatsApp** & **PDF** export |

---

## System Architecture

```mermaid
flowchart LR
  Client["Angular 18 Client (W3.CSS)"] -->|POST /api/bills/analyze| API["Express API Server (:5000)"]
  API -->|"Multer Temp Upload (max 50MB, finally cleanup)"| Extract["Extractor Adapter (ocr.service.js)"]
  Extract -->|If LLM_API_KEY set| Gemini["Gemini Vision (gemini-3.5-flash)"]
  Extract -->|Offline / Fallback| ML["FastAPI OCR + ML (:8001)\nRapidOCR + OpenCV + scikit-learn"]
  Gemini -->|Structured Fields| Audit["Deterministic Audit Service\n(audit.service.js)"]
  ML -->|Structured Fields + Multi-Metal| Audit
  Audit -->|Sanitized Report| DB["MongoDB (Mongoose)"]
  Audit -->|jewelleryReport + Flags + Questions| Client
```

## Deterministic Audit Flow

```mermaid
flowchart TD
  Start["Uploaded Bill Photo / PDF\nor Manual Calculator Input"] --> Detect{"Detect Metals"}
  Detect -->|Gold only| G["gold_only"]
  Detect -->|Silver only| S["silver_only"]
  Detect -->|Gold + Silver| C["combined_gold_silver"]
  Detect -->|Platinum / Diamond / Other| M["multi_metal"]
  G & S & C & M --> Math["Pure Math Check\nnetWeight, metalValue, VA%, making"]
  Math --> GST["GST Check\n3% composite (1.5% + 1.5%)\nor 5% job-work flag"]
  GST --> HUID{"Gold > 2g\n& HUID missing?"}
  HUID -->|Yes| Flag["Add Flag + Polite Question\n(EN / TA / HI)"]
  HUID -->|No| Savings["Savings & Fairness Meter\n+ What to Buy Next"]
  Flag --> Savings
```

## Upload-to-Report Sequence

```mermaid
sequenceDiagram
  actor User
  participant UI as Angular (:4200)
  participant API as Express (:5000)
  participant AI as Gemini Vision / RapidOCR (:8001)
  participant Audit as audit.service.js
  participant DB as MongoDB

  User->>UI: Upload bill photo or open Sample Bill
  UI->>API: POST /api/bills/analyze (FormData)
  API->>AI: Extract text & structured fields
  AI-->>API: items[], weights, charges, GST, printedTotal
  API->>Audit: Deterministic math & mismatch checks
  Audit-->>API: jewelleryReport, flags, savingsAnalysis, questionsToAsk
  API->>DB: Save sanitized report (temp file deleted in finally)
  API-->>UI: 200 OK JSON Report
  UI-->>User: 2-column report + Voice + WhatsApp + Print PDF
```

---

## Core Features

- **Auto Multi-Metal Detection**: Detects `gold_only`, `silver_only`, `combined_gold_silver`, and `multi_metal` bills with per-metal subtotals and combined grand totals.
- **4-Tab Modern UI** (Angular 18 + W3.CSS):
  - **Gold Bill Analyzer** (24K / 22K / 18K + BIS HUID check)
  - **Silver Bill Analyzer** (999 Fine / 925 Sterling)
  - **Quick Bill Calculator** (instant live verification with no upload needed)
  - **Sample Bills** (1-click Gold Necklace, Silver Anklet, and Combined Gold + Silver bills)
- **Live Inline Editing**: Edit any OCR number or click **+ Gold Item / + Silver Item** to recalculate totals immediately.
- **Savings & Fairness Meter**: Shows **You Saved ₹X** or **Extra Charge: ₹X** against typical market VA benchmarks (`10%` gold, `5%` silver).
- **What to Buy Next**: Educational comparison cards for Wear & Gift (`22K` / `925`), Pure Investment (`24K` coins/bars / ETFs), and Budget Diversification (`999` silver).
- **Family-Friendly Multilingual Experience (`EN | தமிழ் | हिन्दी`)**: Polite **Questions to Ask the Jeweller**, **Copy for WhatsApp**, **Listen to Summary** full voice read-aloud (`speechSynthesis`), and clean `@media print` PDF layout.
- **Privacy & Safety**: Never logs raw customer identifiers or uploaded file contents; temporary upload files (any resolution, up to `50 MB`) are always deleted in a `finally` block.

---

## Project Structure

```text
ClearBill/
├── client/        # Angular 18 + W3.CSS frontend (:4200)
├── server/        # Node.js + Express + Mongoose API (:5000)
├── ml_service/    # Python FastAPI + RapidOCR (ONNX/OpenCV) + scikit-learn (:8001)
├── docs/assets/   # Hero banner & animated SVG flow
└── docker-compose.yml
```

## Quick Start (Local Development)

### 1. Python ML & OCR Service (`ml_service/`)

```powershell
cd D:\ClearBill\ml_service
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# Optional: regenerate dataset, train, and evaluate
.\.venv\Scripts\python.exe training/prepare_dataset.py --output-dir data --seed 42
.\.venv\Scripts\python.exe training/train_model.py --data-dir data --output-dir artifacts --seed 42
.\.venv\Scripts\python.exe training/evaluate.py --artifacts-dir artifacts --test-file data/test.jsonl --min-acc 0.75

# Start FastAPI server
.\.venv\Scripts\uvicorn.exe app.main:app --port 8001
```

### 2. Express Backend (`server/`)

```powershell
cd D:\ClearBill\server
copy .env.example .env
# Edit server/.env:
#   DEMO_MODE=false
#   LLM_API_KEY=your_gemini_api_key   (optional; OCR_API_KEY can stay blank)
#   ML_SERVICE_URL=http://127.0.0.1:8001
#   MONGO_URI=your_mongodb_uri        (URL-encode @ as %40 in passwords)

npm install
npm test
npm run dev
```

### 3. Angular Frontend (`client/`)

```powershell
cd D:\ClearBill\client
npm install
npm start
```

Open **`http://localhost:4200`** in your browser.

---

## Environment Variables (`server/.env`)

| Variable | Description |
| --- | --- |
| `PORT` | Express API port (default `5000`) |
| `MONGO_URI` | MongoDB / MongoDB Atlas URI (`@` in password must be `%40`) |
| `CORS_ORIGIN` | Allowed frontend origin (`http://localhost:4200`) |
| `MAX_UPLOAD_MB` | Max upload size in MB (up to `50`) |
| `DEMO_MODE` | Set `false` to run live extraction when `LLM_API_KEY` is provided |
| `LLM_API_KEY` | Gemini API key for Vision extraction (`gemini-3.5-flash`) |
| `GEMINI_MODEL` | Optional override for Gemini model (default `gemini-3.5-flash`) |
| `OCR_API_KEY` | Optional/unused when using Gemini Vision or local RapidOCR |
| `ML_SERVICE_URL` | Local FastAPI OCR/ML endpoint (default `http://127.0.0.1:8001`) |

## Verification Commands

```powershell
cd D:\ClearBill\server; npm test
cd D:\ClearBill\ml_service; .\.venv\Scripts\python.exe -m pytest -v
cd D:\ClearBill\client; npm run build
```

## Docker Compose

```bash
cp server/.env.example server/.env
docker compose up --build
```
