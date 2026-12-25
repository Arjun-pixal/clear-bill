"""Prepare de-identified synthetic Indian gold & silver jewellery dataset + optional 3rd-party receipts."""

import argparse
import csv
import hashlib
import json
import re
from pathlib import Path
from typing import Any, Dict, List, Tuple

PII_KEYS = {"customer_name", "patient_name", "phone", "email", "address", "pan", "aadhaar"}

SYNTHETIC_JEWELLERY_ITEMS: List[Dict[str, str]] = [
    # metal_item
    {"brand_or_item": "22K (916) Gold Necklace Gross 24.500g Net 22.000g @ 6850/g", "category": "metal_item", "plain_label_en": "22K Gold Necklace"},
    {"brand_or_item": "22K Gold Bangles Pair 18.200g @ 6850/g", "category": "metal_item", "plain_label_en": "22K Gold Bangles"},
    {"brand_or_item": "18K Gold Diamond Ring 4.100g @ 5600/g", "category": "metal_item", "plain_label_en": "18K Gold Ring"},
    {"brand_or_item": "24K (999) Gold Coin 10.000g @ 7450/g", "category": "metal_item", "plain_label_en": "24K Pure Gold Coin"},
    {"brand_or_item": "925 Sterling Silver Anklet (Payal) 35.000g @ 92/g", "category": "metal_item", "plain_label_en": "925 Silver Anklet"},
    {"brand_or_item": "999 Pure Silver Puja Thali 120.000g @ 98/g", "category": "metal_item", "plain_label_en": "999 Silver Plate"},
    {"brand_or_item": "22K Gold Mangalsutra Chain 14.800g @ 6900/g", "category": "metal_item", "plain_label_en": "22K Gold Mangalsutra"},
    {"brand_or_item": "22K Gold Jhumka Earrings 8.400g @ 6850/g", "category": "metal_item", "plain_label_en": "22K Gold Earrings"},
    # wastage_va
    {"brand_or_item": "Wastage / VA (12%) on Gold Necklace 18084.00", "category": "wastage_va", "plain_label_en": "Value Addition / Wastage Charge"},
    {"brand_or_item": "Value Addition (VA) 14.5% Gold Weight Loss 12400.00", "category": "wastage_va", "plain_label_en": "Value Addition / Wastage Charge"},
    {"brand_or_item": "VA Charges 10% on 22K Bangles 9850.00", "category": "wastage_va", "plain_label_en": "Value Addition / Wastage Charge"},
    {"brand_or_item": "Wastage Allowance 8.5% Net Weight 6400.00", "category": "wastage_va", "plain_label_en": "Value Addition / Wastage Charge"},
    {"brand_or_item": "VA / Gold Loss 16% Fine Filigree 15200.00", "category": "wastage_va", "plain_label_en": "Value Addition / Wastage Charge"},
    {"brand_or_item": "Silver Wastage VA 6% Anklet 240.00", "category": "wastage_va", "plain_label_en": "Silver Wastage Charge"},
    # making_charge
    {"brand_or_item": "Making Charge Rs 450 per gram 6600.00", "category": "making_charge", "plain_label_en": "Craftsmanship / Making Fee"},
    {"brand_or_item": "MC Flat Making Charges Rs 6500.00", "category": "making_charge", "plain_label_en": "Craftsmanship / Making Fee"},
    {"brand_or_item": "Labour & Making Fee @ 350/g 4200.00", "category": "making_charge", "plain_label_en": "Craftsmanship / Making Fee"},
    {"brand_or_item": "Artisan Making Charges Silver 1100.00", "category": "making_charge", "plain_label_en": "Silver Making Fee"},
    {"brand_or_item": "Polish & Handcrafted Making Charge 2800.00", "category": "making_charge", "plain_label_en": "Craftsmanship / Making Fee"},
    {"brand_or_item": "MC 12% on Gold Value 8200.00", "category": "making_charge", "plain_label_en": "Craftsmanship / Making Fee"},
    # stone_charge
    {"brand_or_item": "Kundan & Pearl Stone Charges 2.500g 4500.00", "category": "stone_charge", "plain_label_en": "Precious / Semi-Precious Stone Charge"},
    {"brand_or_item": "AD / Cubic Zirconia Stone Weight 1.800g 1800.00", "category": "stone_charge", "plain_label_en": "Stone & Setting Charge"},
    {"brand_or_item": "Ruby & Emerald Stone Value 9200.00", "category": "stone_charge", "plain_label_en": "Gemstone Charge"},
    {"brand_or_item": "Diamond Solitaire 0.45 ct Studded Charge 32000.00", "category": "stone_charge", "plain_label_en": "Diamond / Stone Charge"},
    {"brand_or_item": "Meenakari Enamel & Stone Fixing Fee 2100.00", "category": "stone_charge", "plain_label_en": "Stone & Enamel Charge"},
    {"brand_or_item": "Less Stone Weight 2.500g Stone Cost 3500.00", "category": "stone_charge", "plain_label_en": "Stone Charge"},
    # hallmark
    {"brand_or_item": "BIS 916 HUID Hallmark: AB12CD", "category": "hallmark", "plain_label_en": "BIS Hallmark & HUID Verification"},
    {"brand_or_item": "HUID Hallmarking Fee Rs 45.00", "category": "hallmark", "plain_label_en": "BIS HUID Hallmarking Fee"},
    {"brand_or_item": "BIS 22K916 Laser Stamp HUID X9K4M2", "category": "hallmark", "plain_label_en": "BIS Hallmark & HUID Verification"},
    {"brand_or_item": "Silver 925 Purity Hallmark Stamp", "category": "hallmark", "plain_label_en": "Silver Purity Hallmark"},
    {"brand_or_item": "Hallmark Certification Charge 53.10", "category": "hallmark", "plain_label_en": "Hallmark Certification Fee"},
    # old_exchange
    {"brand_or_item": "Less: Old 22K Gold Exchange 5.200g 34320.00", "category": "old_exchange", "plain_label_en": "Old Gold Exchange Deduction"},
    {"brand_or_item": "Old Jewellery Buyback Deduction 28500.00", "category": "old_exchange", "plain_label_en": "Old Jewellery Exchange Credit"},
    {"brand_or_item": "Less Old Silver Exchange Value 1850.00", "category": "old_exchange", "plain_label_en": "Old Silver Exchange Deduction"},
    {"brand_or_item": "Melted Old Gold Credit @ 6600/g 19800.00", "category": "old_exchange", "plain_label_en": "Old Gold Exchange Credit"},
    {"brand_or_item": "Trade-in Old Gold Bangle Deduction 41000.00", "category": "old_exchange", "plain_label_en": "Old Gold Exchange Deduction"},
    # tax
    {"brand_or_item": "CGST @ 1.5% on Jewellery Supply 2698.26", "category": "tax", "plain_label_en": "Central GST (1.5%)"},
    {"brand_or_item": "SGST @ 1.5% on Jewellery Supply 2698.26", "category": "tax", "plain_label_en": "State GST (1.5%)"},
    {"brand_or_item": "IGST @ 3.0% Interstate Jewellery 5400.00", "category": "tax", "plain_label_en": "Integrated GST (3%)"},
    {"brand_or_item": "GST 3% Composite Jewellery Tax 4120.00", "category": "tax", "plain_label_en": "Jewellery GST (3%)"},
    {"brand_or_item": "Job Work Making GST @ 5% 650.00", "category": "tax", "plain_label_en": "Job-Work GST (5%)"},
    # discount
    {"brand_or_item": "Festive Making Charge Discount 1500.00", "category": "discount", "plain_label_en": "Store / Making Discount"},
    {"brand_or_item": "Loyalty Member Discount 1200.00", "category": "discount", "plain_label_en": "Customer Discount"},
    {"brand_or_item": "Less Special Showroom Rebate 2500.00", "category": "discount", "plain_label_en": "Showroom Discount"},
    {"brand_or_item": "Privilege Card Discount on VA 1800.00", "category": "discount", "plain_label_en": "Privilege Discount"},
    {"brand_or_item": "Round Off / Goodwill Deduction 15.50", "category": "discount", "plain_label_en": "Round-Off Deduction"},
    # total
    {"brand_or_item": "Grand Total Payable: Rs 185280.52", "category": "total", "plain_label_en": "Final Bill Total"},
    {"brand_or_item": "Net Amount Payable: 95400.00", "category": "total", "plain_label_en": "Final Bill Total"},
    {"brand_or_item": "Invoice Total (Incl. GST): 212300.00", "category": "total", "plain_label_en": "Final Bill Total"},
    {"brand_or_item": "Total Bill Value: 48250.00", "category": "total", "plain_label_en": "Final Bill Total"},
    {"brand_or_item": "Balance Amount Paid: 142000.00", "category": "total", "plain_label_en": "Final Bill Total"},
]


def normalize_text(text: str) -> str:
    return re.sub(r"\s+", " ", str(text or "")).strip()


def apply_ocr_typo_augmentations(record: Dict[str, str]) -> List[Dict[str, str]]:
    """Generate realistic OCR-noisy variants of a canonical jewellery line (kept in the same split)."""
    base = record["brand_or_item"]
    variants = [record]

    # Variant 1: lowercase + compact spacing + Rs. -> Rs
    v1 = normalize_text(base.replace("Rs.", "Rs").replace("(", " ").replace(")", " ")).lower()
    if v1 != base.lower():
        variants.append({**record, "brand_or_item": v1})

    # Variant 2: common OCR digit/letter confusions (0->O in words/codes or Gross->Gr.Wt)
    v2 = (
        base.replace("Gross", "Gr.Wt")
        .replace("Net", "N.Wt")
        .replace("Making Charge", "MC")
        .replace("Wastage", "Wastge")
        .replace("CGST", "C.GST")
        .replace("SGST", "S.GST")
    )
    if v2 != base:
        variants.append({**record, "brand_or_item": v2})

    return variants


def map_external_receipt_line(text: str) -> str:
    """Map generic SROIE/CORD/Kaggle receipt lines into safe ClearBill classes."""
    lower = text.lower()
    if re.search(r"\b(cgst|sgst|igst|gst|vat|tax|service\s*tax)\b", lower):
        return "tax"
    if re.search(r"\b(grand\s*total|net\s*total|total\s*payable|amount\s*paid|invoice\s*total|total)\b", lower):
        return "total"
    return "other"


def load_extra_receipts(extra_path: Path) -> List[Dict[str, str]]:
    """Load optional 3rd-party CSV or JSONL receipt lines and map to safe classes."""
    records: List[Dict[str, str]] = []
    if not extra_path.exists():
        return records

    if extra_path.suffix.lower() == ".csv":
        with extra_path.open("r", encoding="utf-8", newline="") as fh:
            reader = csv.DictReader(fh)
            for row in reader:
                text = normalize_text(row.get("text") or row.get("line") or row.get("brand_or_item") or "")
                if not text:
                    continue
                cat = map_external_receipt_line(text)
                records.append({"brand_or_item": text, "category": cat, "plain_label_en": cat.title()})
    else:
        for raw in extra_path.read_text(encoding="utf-8").splitlines():
            stripped = raw.strip()
            if not stripped:
                continue
            obj = json.loads(stripped)
            lines = obj.get("lines") if isinstance(obj.get("lines"), list) else [obj]
            for entry in lines:
                text = normalize_text(entry.get("text") or entry.get("brand_or_item") or "") if isinstance(entry, dict) else normalize_text(str(entry))
                if not text:
                    continue
                cat = map_external_receipt_line(text)
                records.append({"brand_or_item": text, "category": cat, "plain_label_en": cat.title()})
    return records


def sanitize_record(record: Dict[str, Any]) -> Dict[str, Any]:
    return {k: v for k, v in record.items() if k.lower() not in PII_KEYS}


def deterministic_stratified_split(
    records: List[Dict[str, Any]],
    seed: int = 42,
    train_ratio: float = 0.7,
    val_ratio: float = 0.15,
    augment_train: bool = True,
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], List[Dict[str, Any]]]:
    seen_items = set()
    by_category: Dict[str, List[Dict[str, Any]]] = {}

    for rec in records:
        clean = sanitize_record(rec)
        key = normalize_text(str(clean.get("brand_or_item", ""))).lower()
        if not key or key in seen_items:
            continue
        seen_items.add(key)
        cat = str(clean.get("category", "metal_item"))
        by_category.setdefault(cat, []).append(clean)

    train, val, test = [], [], []
    for cat in sorted(by_category.keys()):
        group = sorted(
            by_category[cat],
            key=lambda r: hashlib.sha256(f"{seed}:{r['brand_or_item']}".encode("utf-8")).hexdigest(),
        )
        n = len(group)
        n_train = max(1, int(round(n * train_ratio)))
        n_val = max(1, int(round(n * val_ratio)))
        if n_train + n_val >= n and n >= 3:
            n_val = 1
            n_train = max(1, n - 2)

        for item in group[:n_train]:
            if augment_train:
                train.extend(apply_ocr_typo_augmentations(item))
            else:
                train.append(item)
        val.extend(group[n_train : n_train + n_val])
        test.extend(group[n_train + n_val :])

    return train, val, test


def write_jsonl(path: Path, records: List[Dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as fh:
        for rec in records:
            fh.write(json.dumps(rec, ensure_ascii=False) + "\n")


def main() -> None:
    parser = argparse.ArgumentParser(description="Prepare ClearBill jewellery ML dataset splits.")
    parser.add_argument("--input", default=None, help="Optional external JSONL.")
    parser.add_argument("--extra-receipts", default=None, help="Optional 3rd-party CSV/JSONL receipts.")
    parser.add_argument("--output-dir", default="data", help="Output directory for splits.")
    parser.add_argument("--seed", type=int, default=42, help="Deterministic split seed.")
    args = parser.parse_args()

    if args.input:
        records = [
            json.loads(line)
            for line in Path(args.input).read_text(encoding="utf-8").splitlines()
            if line.strip()
        ]
    else:
        records = list(SYNTHETIC_JEWELLERY_ITEMS)

    if args.extra_receipts:
        records.extend(load_extra_receipts(Path(args.extra_receipts)))

    train, val, test = deterministic_stratified_split(records, seed=args.seed, augment_train=True)
    out_dir = Path(args.output_dir)
    write_jsonl(out_dir / "train.jsonl", train)
    write_jsonl(out_dir / "val.jsonl", val)
    write_jsonl(out_dir / "test.jsonl", test)

    summary = {"total": len(train) + len(val) + len(test), "train": len(train), "val": len(val), "test": len(test), "seed": args.seed}
    print(json.dumps(summary))


if __name__ == "__main__":
    main()
