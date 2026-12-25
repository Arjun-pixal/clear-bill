"""Train ClearBill jewellery bill line classifier and plain-label retriever."""

import argparse
import json
from pathlib import Path
from typing import Any, Dict, List

import joblib
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import LabelEncoder


def load_jsonl(path: Path) -> List[Dict[str, Any]]:
    return [
        json.loads(line)
        for line in path.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]


def main() -> None:
    parser = argparse.ArgumentParser(description="Train ClearBill jewellery ML baseline.")
    parser.add_argument("--data-dir", default="data", help="Directory containing train.jsonl and val.jsonl.")
    parser.add_argument("--output-dir", default="artifacts", help="Directory to save model artifacts.")
    parser.add_argument("--seed", type=int, default=42, help="Random seed.")
    args = parser.parse_args()

    data_dir = Path(args.data_dir)
    out_dir = Path(args.output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    train_records = load_jsonl(data_dir / "train.jsonl")
    val_path = data_dir / "val.jsonl"
    val_records = load_jsonl(val_path) if val_path.exists() else []

    x_train = [r["brand_or_item"] for r in train_records]
    y_train_raw = [r["category"] for r in train_records]

    label_encoder = LabelEncoder()
    y_train = label_encoder.fit_transform(y_train_raw)

    category_model = Pipeline(
        [
            ("tfidf", TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4), sublinear_tf=True)),
            ("clf", LogisticRegression(max_iter=1000, C=5.0, random_state=args.seed)),
        ]
    )
    category_model.fit(x_train, y_train)

    matcher_vectorizer = TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4))
    matcher_matrix = matcher_vectorizer.fit_transform(x_train)
    generic_matcher = {
        "vectorizer": matcher_vectorizer,
        "matrix": matcher_matrix,
        "records": [
            {
                "brand_or_item": r["brand_or_item"],
                "category": r["category"],
                "plain_label_en": r.get("plain_label_en", r["category"]),
            }
            for r in train_records
        ],
    }

    train_preds = category_model.predict(x_train)
    train_acc = float(accuracy_score(y_train, train_preds))
    val_acc = None
    val_macro_f1 = None
    if val_records:
        x_val = [r["brand_or_item"] for r in val_records]
        y_val = label_encoder.transform([r["category"] for r in val_records])
        val_preds = category_model.predict(x_val)
        val_acc = round(float(accuracy_score(y_val, val_preds)), 4)
        val_macro_f1 = round(float(f1_score(y_val, val_preds, average="macro")), 4)

    metrics = {
        "modelVersion": "jewellery-tfidf-logreg-v1",
        "seed": args.seed,
        "trainSamples": len(train_records),
        "valSamples": len(val_records),
        "trainAccuracy": round(train_acc, 4),
        "valAccuracy": val_acc,
        "valMacroF1": val_macro_f1,
        "classes": label_encoder.classes_.tolist(),
    }

    joblib.dump(category_model, out_dir / "category_model.joblib")
    joblib.dump(generic_matcher, out_dir / "generic_matcher.joblib")
    joblib.dump(label_encoder, out_dir / "label_encoder.joblib")
    (out_dir / "metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")

    print(json.dumps(metrics))


if __name__ == "__main__":
    main()
