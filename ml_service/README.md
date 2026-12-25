# ClearBill ML Service

Lightweight scikit-learn + FastAPI service for bill line-item categorization (`medicine | lab | consultation | room`) and brand-to-generic salt matching.

## Setup (PowerShell)

```powershell
cd D:\ClearBill\ml_service
py -3.13 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

## Train, Evaluate, Test, and Run

```powershell
# 1. Generate de-identified dataset splits
.\.venv\Scripts\python.exe training/prepare_dataset.py --output-dir data --seed 42

# 2. Train category classifier & brand-to-generic matcher
.\.venv\Scripts\python.exe training/train_model.py --data-dir data --output-dir artifacts --seed 42

# 3. Evaluate on test split (fails if accuracy < --min-acc)
.\.venv\Scripts\python.exe training/evaluate.py --artifacts-dir artifacts --test-file data/test.jsonl --min-acc 0.75

# 4. Run FastAPI tests
.\.venv\Scripts\python.exe -m pytest -v

# 5. Start inference server
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8001
```
