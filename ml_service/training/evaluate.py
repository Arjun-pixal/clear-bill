"""Evaluate saved ClearBill jewellery ML artifacts with per-class P/R/F1 and confusion pairs."""

import argparse
import json
import sys
from pathlib import Path
from typing import Any, Dict, List

import joblib
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
)


def load_jsonl(path: Path) -> List[Dict[str, Any]]:
    return [
        json.loads(line)
        for line in path.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate ClearBill jewellery ML artifacts.")
    parser.add_argument("--artifacts-dir", default="artifacts", help="Artifacts directory.")
    parser.add_argument("--test-file", default="data/test.jsonl", help="Test JSONL path.")
    parser.add_argument("--min-acc", type=float, default=0.75, help="Minimum category accuracy.")
    args = parser.parse_args()

    art_dir = Path(args.artifacts_dir)
    category_model = joblib.load(art_dir / "category_model.joblib")
    label_encoder = joblib.load(art_dir / "label_encoder.joblib")

    test_records = load_jsonl(Path(args.test_file))
    x_test = [r["brand_or_item"] for r in test_records]
    y_true = label_encoder.transform([r["category"] for r in test_records])
    y_pred = category_model.predict(x_test)

    classes = label_encoder.classes_.tolist()
    cat_acc = float(accuracy_score(y_true, y_pred))
    macro_f1 = float(f1_score(y_true, y_pred, average="macro"))
    cm = confusion_matrix(y_true, y_pred, labels=list(range(len(classes)))).tolist()

    cls_rep = classification_report(
        y_true,
        y_pred,
        labels=list(range(len(classes))),
        target_names=classes,
        output_dict=True,
        zero_division=0,
    )
    per_class = {
        cls_name: {
            "precision": round(float(cls_rep[cls_name]["precision"]), 4),
            "recall": round(float(cls_rep[cls_name]["recall"]), 4),
            "f1": round(float(cls_rep[cls_name]["f1-score"]), 4),
            "support": int(cls_rep[cls_name]["support"]),
        }
        for cls_name in classes
    }

    confusion_pairs = []
    for i, actual_cls in enumerate(classes):
        for j, pred_cls in enumerate(classes):
            if i != j and cm[i][j] > 0:
                confusion_pairs.append(
                    {"actual": actual_cls, "predicted": pred_cls, "count": cm[i][j]}
                )

    report = {
        "testSamples": len(test_records),
        "categoryAccuracy": round(cat_acc, 4),
        "macroF1": round(macro_f1, 4),
        "perClass": per_class,
        "confusionPairs": confusion_pairs,
    }
    print(json.dumps(report, indent=2))

    if cat_acc < args.min_acc:
        print(
            f"ERROR: categoryAccuracy {cat_acc:.4f} is below --min-acc {args.min_acc:.4f}",
            file=sys.stderr,
        )
        sys.exit(1)


if __name__ == "__main__":
    main()
