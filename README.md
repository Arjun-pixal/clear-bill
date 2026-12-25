# ClearBill Jewellery — Gold, Silver & Multi-Metal Bill Analyzer

ClearBill Jewellery is a full-stack **Gold, Silver & Multi-Metal Jewellery Bill Analyzer** built with **Angular 18 (W3.CSS)**, **Node.js + Express**, **MongoDB (Mongoose)**, and a **Python FastAPI + RapidOCR (ONNX/OpenCV) + scikit-learn** ML service.

It helps customers verify jewellery invoices in seconds — checking gross/stone/net weight math, rate per gram, wastage (VA%), making charges, BIS HUID hallmark presence, 3% composite GST (and 5% job-work GST flags), old gold/silver exchange deductions, and printed vs. computed totals.

> **Disclaimer:** Informational aid only — confirm weights, purity (BIS HUID), making charges, and GST with your jeweller. ClearBill does not provide legal, tax, or financial advice.

## Architecture

```mermaid
flowchart LR
  Client["Angular 18 Client (W3.CSS)"] -->|POST /api/bills/analyze| API["Express API Server (:5000)"]
  API -->|Multer Temp Upload (max 50MB, finally cleanup)| Extract["Extractor Adapter (ocr.service.js)"]
  Extract -->|If LLM_API_KEY set| Gemini["Gemini Vision (gemini-3.5-flash)"]
  Extract -->|Offline / Fallback| ML["FastAPI OCR + ML (:8001)\nRapidOCR + OpenCV + scikit-learn"]
  Gemini -->|Structured Fields| Audit["Deterministic Audit Service\n(audit.service.js)"]
  ML -->|Structured Fields + Multi-Metal| Audit
  Audit -->|Sanitized Report| DB["MongoDB (Mongoose)"]
  Audit -->|jewelleryReport + Flags + Questions| Client
```

## Key Features

- **Automatic Multi-Metal Bill Detection**: Classifies bills as `gold_only`, `silver_only`, `combined_gold_silver`, or `multi_metal` (platinum, diamond, coins, other) and calculates per-metal subtotals + combined grand totals.
- **Deterministic Math & GST Verification** (`server/src/services/audit.service.js`):
  - `netWeight = grossWeight - stoneWeight`
  - `metalValue = netWeight * ratePerGram`
  - Wastage (VA%) and making charge checks (flags high VA% `> 18%`)
  - Missing 6-character BIS HUID hallmark detection on gold items `> 2g`
  - Standard `3%` composite GST (`1.5% CGST + 1.5% SGST` or `3% IGST`) vs. `5%` job-work GST checks
  - Invoice-level `SERVICE_TOTAL_MISMATCH`, `GRAND_TOTAL_MISMATCH`, and `GST_BASE_CHECK` flags (deduplicated)
- **Live Extraction with Safe Fallback**:
  - **Primary**: Gemini Vision (`gemini-3.5-flash`) when `LLM_API_KEY` is configured in `server/.env`.
  - **Offline Fallback**: Local FastAPI service using OpenCV preprocessing (EXIF auto-rotate, resizing, CLAHE contrast boost, sharpening) + RapidOCR bounding-box row grouping + trained scikit-learn line classifier.
  - All math verification remains strictly deterministic in Node.js — LLM output never replaces calculations.
- **4-Tab Customer-Friendly UI** (Angular 18 + W3.CSS):
  - **Gold Bill Analyzer** (24K / 22K / 18K + BIS HUID)
  - **Silver Bill Analyzer** (999 Fine / 925 Sterling)
  - **Quick Bill Calculator** (manual live check without uploading a photo)
  - **Sample Bills** (1-click Gold Necklace, Silver Anklet, and Combined Gold + Silver bills)
- **Savings & Fairness Check**: Compares actual VA + making charges against typical market benchmarks (`10%` gold, `5%` silver) with a visual meter (`Low Charge` / `Fair` / `High VA/MC`).
- **Smart Buying Suggestions ("What to Buy Next")**: General educational tips comparing Wear & Gift (`22K` / `925`), Pure Investment (`24K` coins/bars / ETFs), and Budget Diversification (`999` silver).
- **Multilingual Support (`EN | தமிழ் | हिन्दी`)**: Polite copy-ready **Questions to Ask the Jeweller**, **Copy for WhatsApp**, **Full Audio Read-Aloud** (`speechSynthesis` speaking metal cost, wastage, making charge, GST, totals, and savings), and clean `@media print` PDF export.
- **Inline Edit Mode**: Fix OCR numbers or **+ Gold Item / + Silver Item** rows directly in the report and watch totals recalculate live.
- **Privacy & Safety**: Raw customer identifiers and uploaded file contents are never logged; temporary upload files are always deleted inside a `finally` block.

## Project Structure

```text
ClearBill/
├── client/        # Angular 18 + W3.CSS frontend (:4200)
├── server/        # Node.js + Express + Mongoose API (:5000)
├── ml_service/    # Python FastAPI + RapidOCR (ONNX/OpenCV) + scikit-learn (:8001)
└── docker-compose.yml
```

## Quick Start (Local Development)

### 1. Python ML & OCR Service (`ml_service/`)

```powershell
cd D:\ClearBill\ml_service
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# Optional: re-generate dataset, train, and evaluate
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
# Edit .env:
#   DEMO_MODE=false
#   LLM_API_KEY=your_gemini_api_key   (optional; OCR_API_KEY can remain blank)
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

## Environment Variables (`server/.env`)

| Variable | Description |
| --- | --- |
| `PORT` | Express API port (default `5000`) |
| `MONGO_URI` | MongoDB / MongoDB Atlas connection string (`@` in password must be `%40`) |
| `CORS_ORIGIN` | Allowed frontend origin (`http://localhost:4200`) |
| `MAX_UPLOAD_MB` | Maximum upload size in MB (up to `50`) |
| `DEMO_MODE` | Set `false` to run live extraction when `LLM_API_KEY` is provided |
| `LLM_API_KEY` | Gemini API key for fast, high-accuracy Vision extraction (`gemini-3.5-flash`) |
| `GEMINI_MODEL` | Optional override for Gemini model name (default `gemini-3.5-flash`) |
| `OCR_API_KEY` | Optional/unused when using Gemini Vision or local RapidOCR |
| `ML_SERVICE_URL` | Local FastAPI OCR/ML endpoint (default `http://127.0.0.1:8001`) |

## Verification Commands

```powershell
# Backend unit & API tests
cd D:\ClearBill\server; npm test

# Python ML & OCR tests
cd D:\ClearBill\ml_service; .\.venv\Scripts\python.exe -m pytest -v

# Angular production build
cd D:\ClearBill\client; npm run build
```

## Docker Compose

```bash
cp server/.env.example server/.env
docker compose up --build
```

- Frontend: `http://localhost:4200`
- Backend API: `http://localhost:5000/api/health`
