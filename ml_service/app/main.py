"""ClearBill Gold & Silver Jewellery ML Inference Service (FastAPI)."""

import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, File, HTTPException, UploadFile
from pydantic import BaseModel, Field

from app.analyzer_model import BillAnalyzerModel
from app.ocr_model import extract_text_from_image_bytes, warmup_ocr

BASE_DIR = Path(__file__).resolve().parent.parent
ARTIFACTS_DIR = Path(os.environ.get("ARTIFACTS_DIR", BASE_DIR / "artifacts"))

analyzer = BillAnalyzerModel(ARTIFACTS_DIR)


def load_artifacts(artifacts_dir: Optional[Path] = None) -> bool:
    target_dir = artifacts_dir or ARTIFACTS_DIR
    return analyzer.load(target_dir)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    load_artifacts()
    warmup_ocr()
    yield


app = FastAPI(title="ClearBill Jewellery ML Service", version="2.0.0", lifespan=lifespan)


class LineItemInput(BaseModel):
    name: str = Field(..., min_length=1)
    amount: Optional[float] = None


class PredictLinesRequest(BaseModel):
    items: List[LineItemInput] = Field(default_factory=list)


class PredictedLineItem(BaseModel):
    name: str
    category: str
    plainLabelEn: str
    confidence: float
    needsReview: bool
    amount: Optional[float] = None


class PredictLinesResponse(BaseModel):
    modelVersion: str
    items: List[PredictedLineItem]


@app.get("/health")
def health() -> Dict[str, Any]:
    if not analyzer.loaded:
        load_artifacts()
    return {
        "status": "ok" if analyzer.loaded else "degraded",
        "modelLoaded": bool(analyzer.loaded),
        "modelVersion": analyzer.model_version,
    }


@app.post("/predict-lines", response_model=PredictLinesResponse)
def predict_lines(payload: PredictLinesRequest) -> PredictLinesResponse:
    if not analyzer.loaded and not load_artifacts():
        raise HTTPException(
            status_code=503,
            detail="ML artifacts are missing. Run training/prepare_dataset.py and training/train_model.py first.",
        )

    items = analyzer.predict_items([item.model_dump() for item in payload.items])
    return PredictLinesResponse(modelVersion=analyzer.model_version, items=items)


@app.post("/extract-and-analyze")
async def extract_and_analyze(file: UploadFile = File(...)) -> Dict[str, Any]:
    if not analyzer.loaded and not load_artifacts():
        raise HTTPException(
            status_code=503,
            detail="ML artifacts are missing. Run training/prepare_dataset.py and training/train_model.py first.",
        )

    image_bytes = await file.read()
    try:
        raw_text, lines, ocr_engine = extract_text_from_image_bytes(image_bytes)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Unable to read image for OCR: {exc}") from exc

    if not lines:
        raise HTTPException(
            status_code=422,
            detail="No readable text was detected in the uploaded image.",
        )

    analyzed = analyzer.parse_jewellery_bill(lines)
    return {
        "rawText": raw_text,
        "lines": lines,
        "detectedMetals": analyzed.get("detectedMetals", []),
        "billType": analyzed.get("billType", "gold_only"),
        "items": analyzed["items"],
        "parsedBill": analyzed["parsedBill"],
        "ocrEngine": ocr_engine,
        "modelVersion": analyzer.model_version,
    }
