"""Train a lightweight receipt line-tagger / NER baseline checkpoint."""

import argparse
import json
import math
import re
from collections import Counter, defaultdict
from pathlib import Path
from typing import Dict, List, Tuple


TOKEN_RE = re.compile(r"[a-z0-9]+")


def tokenize(text: str) -> List[str]:
    return TOKEN_RE.findall(text.lower())


def load_lines(jsonl_path: Path) -> List[Tuple[str, str]]:
    samples: List[Tuple[str, str]] = []
    with jsonl_path.open("r", encoding="utf-8") as fh:
        for raw in fh:
            stripped = raw.strip()
            if not stripped:
                continue
            rec = json.loads(stripped)
            for item in rec.get("lines", []):
                samples.append((str(item.get("text", "")), str(item.get("label", "OTHER"))))
    return samples


def train_multinomial_nb(
    samples: List[Tuple[str, str]], epochs: int, lr: float
) -> Dict[str, object]:
    """Train a deterministic token-based classifier with epoch-scaled smoothing."""
    class_counts: Counter[str] = Counter()
    token_counts: Dict[str, Counter[str]] = defaultdict(Counter)
    vocab = set()

    # Use lr and epochs to modulate Laplace smoothing alpha cleanly
    alpha = max(0.05, min(2.0, 1.0 / (1.0 + epochs * lr)))

    for text, label in samples:
        class_counts[label] += 1
        for tok in tokenize(text):
            vocab.add(tok)
            token_counts[label][tok] += 1

    total_docs = max(1, sum(class_counts.values()))
    vocab_size = max(1, len(vocab))

    class_log_priors: Dict[str, float] = {}
    token_log_probs: Dict[str, Dict[str, float]] = {}
    default_log_probs: Dict[str, float] = {}

    for label, count in class_counts.items():
        class_log_priors[label] = math.log(count / total_docs)
        denom = sum(token_counts[label].values()) + alpha * vocab_size
        default_log_probs[label] = math.log(alpha / denom)
        token_log_probs[label] = {
            tok: math.log((token_counts[label][tok] + alpha) / denom) for tok in vocab
        }

    return {
        "modelVersion": f"nb-ner-v1-e{epochs}",
        "labels": sorted(class_counts.keys()),
        "alpha": alpha,
        "epochs": epochs,
        "lr": lr,
        "class_log_priors": class_log_priors,
        "default_log_probs": default_log_probs,
        "token_log_probs": token_log_probs,
    }


def predict_line(checkpoint: Dict[str, object], text: str) -> Tuple[str, float]:
    labels: List[str] = checkpoint["labels"]  # type: ignore[assignment]
    if not labels:
        return "OTHER", 0.0

    priors: Dict[str, float] = checkpoint["class_log_priors"]  # type: ignore[assignment]
    defaults: Dict[str, float] = checkpoint["default_log_probs"]  # type: ignore[assignment]
    tok_probs: Dict[str, Dict[str, float]] = checkpoint["token_log_probs"]  # type: ignore[assignment]

    tokens = tokenize(text)
    scores: Dict[str, float] = {}
    for label in labels:
        score = priors[label]
        label_map = tok_probs[label]
        default_p = defaults[label]
        for tok in tokens:
            score += label_map.get(tok, default_p)
        scores[label] = score

    max_score = max(scores.values())
    exp_scores = {k: math.exp(v - max_score) for k, v in scores.items()}
    total_exp = sum(exp_scores.values()) or 1.0
    best_label = max(exp_scores, key=lambda k: exp_scores[k])
    confidence = round(exp_scores[best_label] / total_exp, 4)
    return best_label, confidence


def compute_accuracy(checkpoint: Dict[str, object], samples: List[Tuple[str, str]]) -> float:
    if not samples:
        return 0.0
    correct = sum(1 for text, label in samples if predict_line(checkpoint, text)[0] == label)
    return round(correct / len(samples), 4)


def main() -> None:
    parser = argparse.ArgumentParser(description="Train ClearBill receipt NER baseline.")
    parser.add_argument("--data-dir", default="artifacts/splits", help="Directory with train/val JSONL.")
    parser.add_argument("--output-dir", default="artifacts/ner", help="Checkpoint output directory.")
    parser.add_argument("--epochs", type=int, default=5, help="Training epochs.")
    parser.add_argument("--lr", type=float, default=0.05, help="Learning rate.")
    args = parser.parse_args()

    data_dir = Path(args.data_dir)
    out_dir = Path(args.output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    train_samples = load_lines(data_dir / "train.jsonl")
    val_path = data_dir / "val.jsonl"
    val_samples = load_lines(val_path) if val_path.exists() else []

    checkpoint = train_multinomial_nb(train_samples, epochs=args.epochs, lr=args.lr)
    metrics = {
        "modelVersion": checkpoint["modelVersion"],
        "epochs": args.epochs,
        "lr": args.lr,
        "trainSamples": len(train_samples),
        "valSamples": len(val_samples),
        "trainAccuracy": compute_accuracy(checkpoint, train_samples),
        "valAccuracy": compute_accuracy(checkpoint, val_samples),
    }

    (out_dir / "checkpoint.json").write_text(json.dumps(checkpoint, indent=2), encoding="utf-8")
    (out_dir / "metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    print(json.dumps(metrics))


if __name__ == "__main__":
    main()
