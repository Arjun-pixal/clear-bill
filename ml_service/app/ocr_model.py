"""Model 1: Fast image-to-text OCR extractor with lightweight OpenCV preprocessing and row-box grouping."""

import io
from typing import Any, List, Tuple

from PIL import Image, ImageOps


_rapid_ocr_instance = None
MAX_OCR_SIDE = 960


def _get_rapid_ocr():
    global _rapid_ocr_instance
    if _rapid_ocr_instance is None:
        from rapidocr_onnxruntime import RapidOCR

        _rapid_ocr_instance = RapidOCR()
    return _rapid_ocr_instance


def warmup_ocr() -> None:
    """Pre-load the RapidOCR ONNX models at server startup to avoid first-request lag."""
    try:
        _get_rapid_ocr()
    except Exception:
        pass


def preprocess_image_for_ocr(image: Image.Image):
    """
    Fast (<50ms) EXIF-safe preprocessing for blurry, dark, or oversized phone bill photos:
    - Downscale oversized images (>1280px) so CPU OCR finishes in ~2–5 seconds
    - Upscale tiny images (<800px) so thin digits remain legible
    - Grayscale + CLAHE contrast boost + gentle sharpening (no slow Non-Local Means denoising)
    """
    import cv2
    import numpy as np

    img = np.array(image.convert("RGB"))
    h, w = img.shape[:2]
    max_side = max(h, w)

    if max_side > MAX_OCR_SIDE:
        scale = MAX_OCR_SIDE / float(max_side)
        img = cv2.resize(img, (max(1, int(w * scale)), max(1, int(h * scale))), interpolation=cv2.INTER_AREA)
    elif max_side < 800:
        scale = min(2.0, 1000.0 / max(1, max_side))
        img = cv2.resize(img, (max(1, int(w * scale)), max(1, int(h * scale))), interpolation=cv2.INTER_CUBIC)

    gray = cv2.cvtColor(img, cv2.COLOR_RGB2GRAY)
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    contrasted = clahe.apply(gray)

    # Fast gentle unsharp mask (<10ms) to crisp blurry digits
    blurred = cv2.GaussianBlur(contrasted, (0, 0), sigmaX=1.0)
    sharpened = cv2.addWeighted(contrasted, 1.35, blurred, -0.35, 0)
    return cv2.cvtColor(sharpened, cv2.COLOR_GRAY2RGB)


def group_ocr_boxes_into_rows(results: List[Any], y_tolerance_ratio: float = 0.6) -> List[str]:
    """
    Group RapidOCR [box, text, score] detections sitting on the same horizontal row
    so table columns (e.g., Item | Weight | Rate | Amount) stay together on one line.
    """
    entries = []
    for entry in results or []:
        if not entry or len(entry) < 2:
            continue
        box, text = entry[0], str(entry[1]).strip()
        if not text:
            continue
        try:
            ys = [pt[1] for pt in box]
            xs = [pt[0] for pt in box]
            y_center = sum(ys) / len(ys)
            x_left = min(xs)
            height = max(1.0, max(ys) - min(ys))
        except Exception:
            y_center, x_left, height = 0.0, 0.0, 16.0
        entries.append((y_center, x_left, height, text))

    if not entries:
        return []

    entries.sort(key=lambda e: (e[0], e[1]))
    rows: List[List[Tuple[float, float, float, str]]] = []
    for item in entries:
        yc, xl, h, txt = item
        placed = False
        for row in rows:
            avg_y = sum(r[0] for r in row) / len(row)
            avg_h = sum(r[2] for r in row) / len(row)
            if abs(yc - avg_y) <= max(8.0, avg_h * y_tolerance_ratio):
                row.append(item)
                placed = True
                break
        if not placed:
            rows.append([item])

    merged_lines: List[str] = []
    for row in rows:
        row.sort(key=lambda r: r[1])
        line = " ".join(r[3] for r in row).strip()
        if line:
            merged_lines.append(line)
    return merged_lines


def extract_text_from_image_bytes(image_bytes: bytes) -> Tuple[str, List[str], str]:
    """
    Extract raw text and row-grouped lines from uploaded image bytes.
    Returns (raw_text, lines, ocr_engine).
    """
    if not image_bytes:
        return "", [], "none"

    image = Image.open(io.BytesIO(image_bytes))
    image = ImageOps.exif_transpose(image).convert("RGB")

    # Primary: RapidOCR (ONNX) with fast OpenCV preprocessing + bounding-box row grouping
    try:
        processed = preprocess_image_for_ocr(image)
        ocr = _get_rapid_ocr()
        # EXIF orientation is already applied, so skip the per-box angle classifier for 3x faster CPU OCR
        result, _ = ocr(processed, use_det=True, use_cls=False, use_rec=True)
        if not result:
            import numpy as np

            fallback_img = image.copy()
            fallback_img.thumbnail((MAX_OCR_SIDE, MAX_OCR_SIDE))
            result, _ = ocr(np.array(fallback_img), use_det=True, use_cls=False, use_rec=True)
        if result:
            lines = group_ocr_boxes_into_rows(result)
            return "\n".join(lines), lines, "rapidocr-onnx-cv2-fast"
        return "", [], "rapidocr-onnx-cv2-fast"
    except ImportError:
        pass

    # Secondary fallback: pytesseract (if installed)
    try:
        import pytesseract

        raw_text = pytesseract.image_to_string(image) or ""
        lines = [ln.strip() for ln in raw_text.splitlines() if ln.strip()]
        return raw_text.strip(), lines, "pytesseract"
    except ImportError as exc:
        raise RuntimeError(
            "No OCR engine available. Install rapidocr-onnxruntime or pytesseract."
        ) from exc
