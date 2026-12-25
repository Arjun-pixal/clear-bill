"""Build a brand-medicine-to-generic-salt matcher with confidence thresholds."""

import argparse
import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional


TOKEN_RE = re.compile(r"[a-z0-9]+")


def normalize_med_tokens(text: str) -> List[str]:
    return TOKEN_RE.findall(text.lower())


def jaccard_score(a: List[str], b: List[str]) -> float:
    set_a = set(a)
    set_b = set(b)
    if not set_a or not set_b:
        return 0.0
    return len(set_a & set_b) / len(set_a | set_b)


def match_generic(
    description: str,
    entries: List[Dict[str, Any]],
    threshold: float = 0.45,
) -> Optional[Dict[str, Any]]:
    query_tokens = normalize_med_tokens(description)
    best_entry = None
    best_score = 0.0

    for entry in entries:
        brand_tokens = normalize_med_tokens(str(entry.get("brandName", "")))
        score = jaccard_score(query_tokens, brand_tokens)
        if score > best_score:
            best_score = score
            best_entry = entry

    if best_entry and best_score >= threshold:
        return {
            "brandName": best_entry["brandName"],
            "genericEquivalent": best_entry["genericEquivalent"],
            "estimatedGenericPrice": best_entry.get("estimatedGenericPrice"),
            "confidence": round(best_score, 4),
        }
    return None


def main() -> None:
    parser = argparse.ArgumentParser(description="Build brand-to-generic matcher index.")
    parser.add_argument("--seed", default="data/brand_generic_seed.json", help="Seed JSON path.")
    parser.add_argument("--output-dir", default="artifacts/generic_map", help="Output directory.")
    parser.add_argument("--threshold", type=float, default=0.45, help="Confidence threshold.")
    args = parser.parse_args()

    entries = json.loads(Path(args.seed).read_text(encoding="utf-8"))
    artifact = {
        "modelVersion": "generic-map-v1",
        "threshold": args.threshold,
        "entries": entries,
    }

    out_dir = Path(args.output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "generic_map.json").write_text(json.dumps(artifact, indent=2), encoding="utf-8")
    print(json.dumps({"entries": len(entries), "threshold": args.threshold}))


if __name__ == "__main__":
    main()
