"""Model 2: Jewellery bill line-item classifier and resilient Indian invoice parser."""

import json
import os
import re
from pathlib import Path
from typing import Any, Dict, List, Optional

import joblib
from sklearn.metrics.pairwise import cosine_similarity

BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_ARTIFACTS_DIR = Path(os.environ.get("ARTIFACTS_DIR", BASE_DIR / "artifacts"))
CONFIDENCE_THRESHOLD = float(os.environ.get("CONFIDENCE_THRESHOLD", "0.35"))

PURITY_RE = re.compile(r"\b(24K|22K|18K|916|999|925)\b", re.I)
HUID_RE = re.compile(r"\bHUID[:\s#-]*([A-Z0-9]{6})\b", re.I)
GROSS_WT_RE = re.compile(
    r"(?:gross\s*(?:wt|weight)|gr\.?\s*wt|weight)[:\s=-]*(\d+(?:\.\d+)?)\s*(?:g|gm|gms|grams?)?",
    re.I,
)
STONE_WT_RE = re.compile(
    r"(?:stone\s*(?:wt|weight)|less\s*(?:stone\s*)?(?:wt|weight)|st\.?\s*wt)[:\s=-]*(\d+(?:\.\d+)?)\s*(?:g|gm|gms|grams?)?",
    re.I,
)
NET_WT_RE = re.compile(
    r"(?:net\s*(?:wt|weight)|n\.?\s*wt)[:\s=-]*(\d+(?:\.\d+)?)\s*(?:g|gm|gms|grams?)?",
    re.I,
)
STANDALONE_WT_RE = re.compile(r"\b(\d+(?:\.\d+)?)\s*(?:g|gm|gms|grams?)\b", re.I)
RATE_RE = re.compile(
    r"(?:@|rate(?:\s*\/\s*g(?:m)?)?)[:\s=-]*(?:rs\.?|inr|₹)?\s*(\d+(?:,\d+)*(?:\.\d+)?)",
    re.I,
)
WASTAGE_PCT_RE = re.compile(r"(?:va|wastage)[^\d%]*(\d+(?:\.\d+)?)\s*%", re.I)
OLD_GOLD_RE = re.compile(
    r"(?:old\s*(?:gold|silver|jewellery)|exchange)[^\d]*(?:rs\.?|inr|₹)?\s*(\d+(?:,\d+)*(?:\.\d+)?)",
    re.I,
)
CGST_RE = re.compile(r"c\.?\s*gst[^\d]*(?:rs\.?|inr|₹)?\s*(\d+(?:,\d+)*(?:\.\d+)?)\s*$", re.I)
SGST_RE = re.compile(r"s\.?\s*gst[^\d]*(?:rs\.?|inr|₹)?\s*(\d+(?:,\d+)*(?:\.\d+)?)\s*$", re.I)
IGST_RE = re.compile(r"i\.?\s*gst[^\d]*(?:rs\.?|inr|₹)?\s*(\d+(?:,\d+)*(?:\.\d+)?)\s*$", re.I)
TOTAL_RE = re.compile(
    r"(?:grand\s*total|total\s*payable|net\s*payable|net\s*total|amount\s*paid|invoice\s*total)\D*(?:rs\.?|inr|₹)?\s*(\d+(?:,\d+)*(?:\.\d+)?)",
    re.I,
)
SUMMARY_LINE_RE = re.compile(
    r"(total\s*gold\s*value|total\s*silver\s*value|total\s*service\s*charges?|grand\s*total|gross\s*amount|net\s*payable|amount\s*in\s*words|rupees\s+.*\bonly\b|subtotal|sub\s*total)",
    re.I,
)
AMOUNT_RE = re.compile(r"(?:rs\.?|inr|₹)?\s*(\d+(?:,\d+)*(?:\.\d+)?)\s*$", re.I)


def _to_float(val: Optional[str]) -> Optional[float]:
    if not val:
        return None
    return float(val.replace(",", ""))


def _extract_last_amount(text: str) -> Optional[float]:
    m = AMOUNT_RE.search(text.strip())
    return _to_float(m.group(1)) if m else None


def _is_summary_line(text: str) -> bool:
    return bool(SUMMARY_LINE_RE.search(text))


class BillAnalyzerModel:
    def __init__(self, artifacts_dir: Optional[Path] = None) -> None:
        self.artifacts_dir = artifacts_dir or DEFAULT_ARTIFACTS_DIR
        self.loaded = False
        self.model_version: Optional[str] = None
        self.category_model = None
        self.generic_matcher = None
        self.label_encoder = None

    def load(self, artifacts_dir: Optional[Path] = None) -> bool:
        target = artifacts_dir or self.artifacts_dir
        cat_path = target / "category_model.joblib"
        matcher_path = target / "generic_matcher.joblib"
        enc_path = target / "label_encoder.joblib"
        metrics_path = target / "metrics.json"

        if not (cat_path.exists() and matcher_path.exists() and enc_path.exists()):
            self.loaded = False
            self.model_version = None
            self.category_model = None
            self.generic_matcher = None
            self.label_encoder = None
            return False

        self.category_model = joblib.load(cat_path)
        self.generic_matcher = joblib.load(matcher_path)
        self.label_encoder = joblib.load(enc_path)
        if metrics_path.exists():
            metrics = json.loads(metrics_path.read_text(encoding="utf-8"))
            self.model_version = metrics.get("modelVersion", "jewellery-tfidf-logreg-v1")
        else:
            self.model_version = "jewellery-tfidf-logreg-v1"
        self.loaded = True
        return True

    def predict_items(self, items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        if not self.loaded and not self.load():
            raise RuntimeError("ML artifacts are missing.")
        if not items:
            return []

        names = [str(item["name"]) for item in items]
        cat_probs = self.category_model.predict_proba(names)
        cat_indices = cat_probs.argmax(axis=1)
        categories = self.label_encoder.inverse_transform(cat_indices)

        q_vecs = self.generic_matcher["vectorizer"].transform(names)
        sims = cosine_similarity(q_vecs, self.generic_matcher["matrix"])
        ref_records = self.generic_matcher["records"]

        results: List[Dict[str, Any]] = []
        for idx, item in enumerate(items):
            cat_conf = float(cat_probs[idx][cat_indices[idx]])
            best_idx = int(sims[idx].argmax())
            matched = ref_records[best_idx]
            confidence = round(cat_conf, 4)
            needs_review = confidence < CONFIDENCE_THRESHOLD

            results.append(
                {
                    "name": item["name"],
                    "category": str(categories[idx]),
                    "plainLabelEn": matched.get("plain_label_en", str(categories[idx])),
                    "confidence": confidence,
                    "needsReview": needs_review,
                    "amount": item.get("amount"),
                }
            )
        return results

    def parse_jewellery_bill(self, lines: List[str]) -> Dict[str, Any]:
        non_empty = [ln.strip() for ln in lines if ln.strip()]
        classified = self.predict_items(
            [{"name": ln, "amount": _extract_last_amount(ln)} for ln in non_empty]
        )
        joined = "\n".join(non_empty)

        # 1. Extract clean jewellerName from top header lines (prefer lines matching Jewellers without trailing digits/noise)
        jeweller_name = None
        for ln in non_empty[:8]:
            if re.search(r"jewell?er|jewell?ery|gold\s*house|ornaments|bullion", ln, re.I):
                cleaned = re.sub(r"\s*[\d'\"|]{2,}.*$", "", ln).strip(" :-|.,")
                if len(cleaned) >= 5:
                    if jeweller_name is None or (len(cleaned) > len(jeweller_name) and not re.search(r"bill|invoice|receipt|tax", cleaned, re.I)):
                        jeweller_name = cleaned
        if jeweller_name:
            jeweller_name = re.sub(r"\s{2,}", " ", jeweller_name).strip()

        # 2. Extract invoice-level charges cleanly (never double-counting GST lines into making/wastage!)
        def _find_line_amount(pattern: str) -> Optional[float]:
            rx = re.compile(pattern, re.I)
            for ln in non_empty:
                m = rx.search(ln)
                if m:
                    return _to_float(m.group(1))
            return None

        purity_m = PURITY_RE.search(joined)
        metal_type = "silver" if re.search(r"\bsilver\b|\b925\b|\bpayal\b", joined, re.I) and not re.search(r"\bgold\b|\b24k\b|\b22k\b|\b999\b|\b916\b", joined, re.I) else "gold"
        purity = purity_m.group(1).upper() if purity_m else ("925" if metal_type == "silver" else "22K")
        if purity == "916":
            purity = "22K (916)"
        elif purity == "999" and metal_type == "gold":
            purity = "24K (999)"
        elif purity == "24K" and "999" in joined:
            purity = "24K (999)"

        huid_m = HUID_RE.search(joined)
        huid_code = huid_m.group(1).upper() if huid_m else None

        gross_m = GROSS_WT_RE.search(joined) or STANDALONE_WT_RE.search(joined)
        stone_m = STONE_WT_RE.search(joined)
        net_m = NET_WT_RE.search(joined)
        rate_m = RATE_RE.search(joined)
        va_pct_m = WASTAGE_PCT_RE.search(joined)

        gross_weight = float(gross_m.group(1)) if gross_m else 0.0
        stone_weight = float(stone_m.group(1)) if stone_m else 0.0
        net_weight = (
            float(net_m.group(1))
            if net_m
            else round(max(0.0, gross_weight - stone_weight), 3)
        )
        rate_per_gram = _to_float(rate_m.group(1)) if rate_m else 0.0
        wastage_pct = float(va_pct_m.group(1)) if va_pct_m else 0.0

        gst_making_inv = _find_line_amount(r"gst\s*on\s*making(?:\s*charges?)?[^\d]*(?:rs\.?|inr|₹)?\s*(\d+(?:,\d+)*(?:\.\d+)?)")
        gst_wastage_inv = _find_line_amount(r"gst\s*on\s*wastage(?:\s*charges?)?[^\d]*(?:rs\.?|inr|₹)?\s*(\d+(?:,\d+)*(?:\.\d+)?)")
        making_inv = _find_line_amount(r"^(?!.*gst).*making\s*charges?[^\d]*(?:rs\.?|inr|₹)?\s*(\d+(?:,\d+)*(?:\.\d+)?)")
        wastage_inv = _find_line_amount(r"^(?!.*gst).*wastage\s*charges?[^\d]*(?:rs\.?|inr|₹)?\s*(\d+(?:,\d+)*(?:\.\d+)?)")
        other_inv = _find_line_amount(r"other\s*charges?[^\d]*(?:rs\.?|inr|₹)?\s*(\d+(?:,\d+)*(?:\.\d+)?)")
        total_gold_val_inv = _find_line_amount(r"total\s*gold\s*value[^\d]*(?:rs\.?|inr|₹)?\s*(\d+(?:,\d+)*(?:\.\d+)?)")
        total_service_inv = _find_line_amount(r"total\s*se\s*r?vice\s*charges?[^\d]*(?:rs\.?|inr|₹)?\s*(\d+(?:,\d+)*(?:\.\d+)?)")
        stone_inv = _find_line_amount(r"^(?!.*less).*stone\s*charges?[^\d]*(?:rs\.?|inr|₹)?\s*(\d+(?:,\d+)*(?:\.\d+)?)")
        old_inv = _find_line_amount(r"(?:old\s*(?:gold|silver|jewellery)|exchange)[^\d]*(?:rs\.?|inr|₹)?\s*(\d+(?:,\d+)*(?:\.\d+)?)")
        printed_total = _find_line_amount(r"(?:grand\s*total|total\s*payable|net\s*payable|net\s*total|amount\s*paid|invoice\s*total)\D*(?:rs\.?|inr|₹)?\s*(\d+(?:,\d+)*(?:\.\d+)?)")

        cgst = 0.0
        sgst = 0.0
        igst = 0.0
        discount = 0.0
        for ln in non_empty:
            if _is_summary_line(ln):
                continue
            mc = CGST_RE.search(ln)
            ms = SGST_RE.search(ln)
            mi = IGST_RE.search(ln)
            if mc:
                cgst += _to_float(mc.group(1)) or 0.0
            elif ms:
                sgst += _to_float(ms.group(1)) or 0.0
            elif mi:
                igst += _to_float(mi.group(1)) or 0.0
            elif re.search(r"\bdiscount\b", ln, re.I):
                discount += _extract_last_amount(ln) or 0.0

        wastage_amount = round(wastage_inv or 0.0, 2)
        making_charge = round(making_inv or 0.0, 2)
        stone_charge = round(stone_inv or 0.0, 2)
        old_exchange = round(old_inv or 0.0, 2)

        metal_value = (
            round(total_gold_val_inv, 2)
            if total_gold_val_inv is not None and total_gold_val_inv > 0
            else round(net_weight * (rate_per_gram or 0.0), 2)
        )
        if rate_per_gram == 0 and net_weight > 0 and metal_value > 0:
            rate_per_gram = round(metal_value / net_weight, 2)
        if wastage_amount == 0 and wastage_pct > 0 and metal_value > 0:
            wastage_amount = round(metal_value * (wastage_pct / 100.0), 2)

        # 3. Build clean, deduplicated items[] (EXCLUDE summary/total/metadata/header lines!)
        METADATA_LINE_RE = re.compile(
            r"(purchase\s*bill|tax\s*invoice|gold\s*purity|silver\s*purity|purity\s*:|net\s*weight|gross\s*weight|gross\s*amount|bill\s*no|invoice\s*no|gstin|phone|date\s*:|customer|address)",
            re.I,
        )
        multi_items: List[Dict[str, Any]] = []
        for idx, item in enumerate(classified):
            ln = item["name"]
            if _is_summary_line(ln) or METADATA_LINE_RE.search(ln):
                continue
            if item["category"] != "metal_item":
                continue
            # Skip bare weight/rate descriptor lines or header shop name
            if jeweller_name and jeweller_name.lower() in ln.lower():
                continue
            if re.match(r"^(gross|net|stone|rate|wt|weight|purity|gold\s*purchase|bill)\b", ln, re.I):
                continue
            if not re.search(r"\b(gold|silver|platinum|diamond|necklace|bangle|ring|chain|anklet|payal|coin|earring|jhumka|mangalsutra|thali|24k|22k|18k|916|999|925)\b", ln, re.I):
                continue

            if re.search(r"\bplatinum\b|\bpt\s*950\b", ln, re.I):
                m_type = "platinum"
            elif re.search(r"\bdiamond\b", ln, re.I):
                m_type = "diamond"
            elif re.search(r"\bsilver\b|\b925\b|\bpayal\b|\banklet\b", ln, re.I):
                m_type = "silver"
            else:
                m_type = "gold"

            ig = GROSS_WT_RE.search(ln)
            ist = STONE_WT_RE.search(ln)
            inet = NET_WT_RE.search(ln)
            ir = RATE_RE.search(ln)
            ip = PURITY_RE.search(ln)
            ih = HUID_RE.search(ln)

            item_gross = float(ig.group(1)) if ig else 0.0
            item_stone = float(ist.group(1)) if ist else 0.0
            item_net = float(inet.group(1)) if inet else round(max(0.0, item_gross - item_stone), 3)
            item_rate = _to_float(ir.group(1)) if ir else 0.0
            item_purity = ip.group(1).upper() if ip else purity
            if item_purity == "916":
                item_purity = "22K (916)"
            elif item_purity == "999" and m_type == "gold":
                item_purity = "24K (999)"

            multi_items.append(
                {
                    "id": f"item-{idx + 1}",
                    "name": ln,
                    "metalType": m_type,
                    "purity": item_purity,
                    "huidCode": ih.group(1).upper() if ih else huid_code,
                    "grossGrams": item_gross,
                    "stoneGrams": item_stone,
                    "netGrams": item_net,
                    "ratePerGram": item_rate or 0.0,
                    "wastagePct": 0.0,
                    "wastageAmount": 0.0,
                    "makingType": "flat",
                    "makingRate": 0.0,
                    "makingCharge": 0.0,
                    "stoneCharge": 0.0,
                    "metalValue": round(item_net * (item_rate or 0.0), 2),
                    "itemTaxable": round(item_net * (item_rate or 0.0), 2),
                }
            )

        # If a single jewellery item was found without inline weight/rate, attach the parsed bill totals
        if len(multi_items) == 1:
            it = multi_items[0]
            if it["grossGrams"] == 0:
                it["grossGrams"] = gross_weight
            if it["stoneGrams"] == 0:
                it["stoneGrams"] = stone_weight
            if it["netGrams"] == 0:
                it["netGrams"] = net_weight
            if it["ratePerGram"] == 0:
                it["ratePerGram"] = rate_per_gram or 0.0
            it["wastagePct"] = wastage_pct
            it["wastageAmount"] = wastage_amount
            it["makingCharge"] = making_charge
            it["stoneCharge"] = stone_charge
            it["metalValue"] = metal_value
            it["itemTaxable"] = round(metal_value + wastage_amount + making_charge + stone_charge, 2)
        elif len(multi_items) == 0 and (net_weight > 0 or metal_value > 0):
            multi_items.append(
                {
                    "id": "item-1",
                    "name": f"{purity} {metal_type.title()} Item",
                    "metalType": metal_type,
                    "purity": purity,
                    "huidCode": huid_code,
                    "grossGrams": gross_weight,
                    "stoneGrams": stone_weight,
                    "netGrams": net_weight,
                    "ratePerGram": rate_per_gram or 0.0,
                    "wastagePct": wastage_pct,
                    "wastageAmount": wastage_amount,
                    "makingType": "flat",
                    "makingRate": making_charge,
                    "makingCharge": making_charge,
                    "stoneCharge": stone_charge,
                    "metalValue": metal_value,
                    "itemTaxable": round(metal_value + wastage_amount + making_charge + stone_charge, 2),
                }
            )

        detected_metals = sorted(set(it["metalType"] for it in multi_items)) if multi_items else [metal_type]
        if any(m in ("platinum", "diamond", "coin", "other") for m in detected_metals):
            bill_type = "multi_metal"
        elif "gold" in detected_metals and "silver" in detected_metals:
            bill_type = "combined_gold_silver"
        elif detected_metals == ["silver"]:
            bill_type = "silver_only"
        else:
            bill_type = "gold_only"

        parsed_bill = {
            "jewellerName": jeweller_name,
            "metalType": metal_type,
            "purity": purity,
            "huidCode": huid_code,
            "grossWeight": gross_weight,
            "stoneWeight": stone_weight,
            "netWeight": net_weight,
            "ratePerGram": rate_per_gram or 0.0,
            "wastagePct": wastage_pct,
            "wastageAmount": wastage_amount,
            "makingCharge": making_charge,
            "stoneCharge": stone_charge,
            "gstOnMaking": round(gst_making_inv or 0.0, 2),
            "gstOnWastage": round(gst_wastage_inv or 0.0, 2),
            "otherCharges": round(other_inv or 0.0, 2),
            "totalGoldValue": round(total_gold_val_inv, 2) if total_gold_val_inv is not None else None,
            "totalServiceCharges": round(total_service_inv, 2) if total_service_inv is not None else None,
            "oldExchangeAmount": old_exchange,
            "discount": round(discount, 2),
            "cgstAmount": round(cgst, 2),
            "sgstAmount": round(sgst, 2),
            "igstAmount": round(igst, 2),
            "printedTotal": printed_total,
        }

        return {
            "items": multi_items,
            "classifiedLines": classified,
            "detectedMetals": detected_metals,
            "billType": bill_type,
            "parsedBill": parsed_bill,
        }
