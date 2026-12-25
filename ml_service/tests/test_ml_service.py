"""Tests for ClearBill Jewellery ML Inference Service."""

import io
from pathlib import Path

from fastapi.testclient import TestClient
from PIL import Image

import app.main as ml_main


def test_health_endpoint() -> None:
    ml_main.load_artifacts()
    with TestClient(ml_main.app) as client:
        res = client.get("/health")
        assert res.status_code == 200
        body = res.json()
        assert body["modelLoaded"] is True
        assert body["modelVersion"] is not None


def test_predict_lines_jewellery_schema() -> None:
    ml_main.load_artifacts()
    with TestClient(ml_main.app) as client:
        res = client.post(
            "/predict-lines",
            json={
                "items": [
                    {"name": "22K (916) Gold Necklace Gross 24.5g Net 22g @ 6850/g"},
                    {"name": "CGST @ 1.5% on Jewellery Supply"},
                ]
            },
        )
        assert res.status_code == 200
        body = res.json()
        assert len(body["items"]) == 2
        assert body["items"][0]["category"] == "metal_item"
        assert body["items"][1]["category"] == "tax"
        assert "plainLabelEn" in body["items"][0]
        assert isinstance(body["items"][0]["confidence"], float)
        assert isinstance(body["items"][0]["needsReview"], bool)


def test_predict_lines_returns_503_when_artifacts_missing(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(ml_main, "ARTIFACTS_DIR", tmp_path)
    ml_main.load_artifacts(tmp_path)
    client = TestClient(ml_main.app)
    res = client.post("/predict-lines", json={"items": [{"name": "22K Gold Ring"}]})
    assert res.status_code == 503
    monkeypatch.undo()
    ml_main.load_artifacts()


def test_extract_and_analyze_with_blank_image_returns_422() -> None:
    ml_main.load_artifacts()
    buf = io.BytesIO()
    Image.new("RGB", (200, 60), color="white").save(buf, format="PNG")
    buf.seek(0)

    with TestClient(ml_main.app) as client:
        res = client.post(
            "/extract-and-analyze",
            files={"file": ("blank.png", buf.getvalue(), "image/png")},
        )
        assert res.status_code == 422


def test_group_ocr_boxes_into_rows_keeps_table_columns_together() -> None:
    from app.ocr_model import group_ocr_boxes_into_rows

    sample_boxes = [
        # Row 2 out of order horizontally
        ([[260, 48], [340, 48], [340, 68], [260, 68]], "447500", 0.98),
        ([[10, 50], [110, 50], [110, 70], [10, 70]], "24K Gold", 0.99),
        ([[140, 49], [200, 49], [200, 69], [140, 69]], "50.000 g", 0.97),
        # Row 1
        ([[15, 10], [200, 10], [200, 30], [15, 30]], "Sri Venkateswara Jewellers", 0.99),
    ]
    rows = group_ocr_boxes_into_rows(sample_boxes)
    assert len(rows) == 2
    assert rows[0] == "Sri Venkateswara Jewellers"
    assert rows[1] == "24K Gold 50.000 g 447500"
