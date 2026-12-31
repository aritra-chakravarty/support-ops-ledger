"""Keyword-based policy retrieval with section citations and explicit precedence."""
from __future__ import annotations
from pathlib import Path
from collections import Counter
import math
import re
from datetime import date

DOCS_DIR = Path(__file__).resolve().parent.parent / "docs"
STOP = {"a","an","the","is","are","was","were","what","when","where","how","do","does","can","i","my","me","to","for","of","in","on","and","or","with","please","tell","about","under","according","your","we","you","it","be","by","after","before","this","that","doesnt","don't","policy","policies","rule","rules","leave","leaves","fees","fee","entitlement","question"}
SYNONYMS = {
    "return": {"return","returns","returning","window"},
    "refund": {"refund","refunds","refunded","refunding"},
    "approval": {"approval","approve","approved","manager","threshold"},
    "cancel": {"cancel","cancellation","cancelled","canceled"},
    "damage": {"damage","damaged","defect","defective"},
    "restricted": {"restricted","restriction","account"},
    "electronics": {"electronics","electronic","device","gadget"},
    "shipment": {"shipment","shipping","dispatch","tracking"},
}

CONFLICT_RULES = [
    {
        "id": "RETURN_WINDOW",
        "title": "Return-window rules with scoped supersession",
        "documents": ["POL-001", "POL-002", "POL-003"],
        "issue": "POL-001 §2 states 14 days; POL-002 §2 states 30 days; POL-003 §1 defines a limited 21-day electronics rule.",
        "resolution": "POL-002 §2 supersedes POL-001 §2 for standard merchandise. POL-003 §1 applies only to electronics orders placed on or after 2026-12-15. Earlier electronics orders and non-electronics orders remain under POL-002.",
        "citations": ["POL-001 §2", "POL-002 §2", "POL-003 §1", "POL-003 §2"],
    },
    {
        "id": "REFUND_APPROVAL_THRESHOLD",
        "title": "Refund approval threshold conflict",
        "documents": ["POL-007", "POL-008"],
        "issue": "POL-007 §2 states INR 5,000; POL-008 §2 states INR 2,500.",
        "resolution": "POL-008 §2 explicitly supersedes POL-007 §2. Refunds greater than INR 2,500 require human approval.",
        "citations": ["POL-007 §2", "POL-008 §2"],
    },
]


def tokenize(value: str) -> list[str]:
    return [t for t in re.findall(r"[a-z0-9]+", value.lower()) if len(t) > 1 and t not in STOP]


def expand_query(query: str) -> set[str]:
    terms = set(tokenize(query))
    expanded = set(terms)
    for values in SYNONYMS.values():
        if terms.intersection(values):
            expanded.update(values)
    return expanded


def parse_documents() -> list[dict]:
    sections = []
    if not DOCS_DIR.exists():
        return sections
    for path in sorted(DOCS_DIR.glob("POL-*.md")):
        text = path.read_text(encoding="utf-8")
        doc_id = "-".join(path.stem.split("-")[:2])
        title_match = re.search(r"^#\s+(.+)$", text, re.M)
        effective_match = re.search(r"^Effective:\s*(\d{4}-\d{2}-\d{2})", text, re.M)
        status_match = re.search(r"^Status:\s*(.+)$", text, re.M)
        title = title_match.group(1).strip() if title_match else path.stem
        effective = effective_match.group(1) if effective_match else None
        status = status_match.group(1).strip() if status_match else "unspecified"
        matches = list(re.finditer(r"^##\s+(?:Section\s+)?(\d+)[.:]?\s*(.*)$", text, re.M | re.I))
        for index, match in enumerate(matches):
            start = match.end()
            end = matches[index + 1].start() if index + 1 < len(matches) else len(text)
            body = text[start:end].strip()
            number = match.group(1)
            heading = match.group(2).strip()
            if body:
                sections.append({
                    "doc_id": doc_id, "title": title, "effective_date": effective,
                    "status": status, "section_number": number,
                    "section_heading": heading, "text": body,
                    "citation": f"{doc_id} §{number}", "source_file": path.name,
                })
    return sections


def retrieve_sections(query: str, top_k: int = 8) -> list[dict]:
    terms = expand_query(query)
    if not terms:
        return []
    sections = parse_documents()
    if not sections:
        return []
    tokenized = [tokenize(s["section_heading"] + " " + s["text"]) for s in sections]
    df = Counter()
    for tokens in tokenized:
        df.update(set(tokens))
    ranked = []
    total = len(sections)
    for section, tokens in zip(sections, tokenized):
        counts = Counter(tokens)
        matched = terms.intersection(counts)
        if not matched:
            continue
        score = 0.0
        for term in matched:
            idf = math.log(1 + (total - df[term] + 0.5) / (df[term] + 0.5))
            score += (1 + math.log(counts[term])) * idf
        ranked.append({**section, "score": round(score, 4), "matched_terms": sorted(matched)})
    ranked.sort(key=lambda row: (row["score"], row["effective_date"] or ""), reverse=True)
    return ranked[:max(1, min(int(top_k), 20))]


def relevant_conflicts(query: str, results: list[dict]) -> list[dict]:
    terms = expand_query(query)
    returned = {row["doc_id"] for row in results}
    conflicts = []
    return_topic = bool(terms.intersection({"return", "returns", "window", "electronics"}))
    approval_topic = bool(terms.intersection({"refund", "approval", "approve", "approved", "manager", "threshold"}))
    for rule in CONFLICT_RULES:
        triggered = (rule["id"] == "RETURN_WINDOW" and return_topic) or (rule["id"] == "REFUND_APPROVAL_THRESHOLD" and approval_topic)
        if triggered or len(set(rule["documents"]).intersection(returned)) >= 2:
            conflicts.append(rule)
    return conflicts


def search_policies(query: str, top_k: int = 8) -> dict:
    if not isinstance(query, str) or not query.strip():
        return {"supported": False, "abstain": True, "query": query, "results": [], "conflicts": [], "citations": [], "message": "A non-empty policy question is required."}
    results = retrieve_sections(query, top_k)
    conflicts = relevant_conflicts(query, results)
    if not results or results[0]["score"] < 1.0:
        return {
            "supported": False, "abstain": True, "query": query,
            "results": [], "conflicts": [], "citations": [],
            "message": "I don't know. The policy knowledge base does not contain sufficient evidence to answer this question.",
        }
    citations = list(dict.fromkeys(row["citation"] for row in results))
    return {
        "supported": True, "abstain": False, "query": query,
        "results": results, "conflicts": conflicts, "citations": citations,
        "message": "Relevant policy sections retrieved. Check scope and supersession before answering.",
    }


def evaluate_return_policy(order: dict, today: date | None = None) -> dict:
    """Deterministic application of the documented return-window rules."""
    today = today or date.today()
    order_date = date.fromisoformat(order["order_date"])
    shipment_status = order["shipment_status"]
    order_status = order["order_status"]
    if order_status == "cancelled" and shipment_status == "cancelled":
        return {"eligible": True, "reason": "Order was cancelled before delivery; no delivered-item return window applies.", "citations": ["POL-004 §1", "POL-006 §2"]}
    if shipment_status != "delivered" or not order.get("delivered_at"):
        return {"eligible": False, "reason": "The order has not been confirmed delivered or cancelled before dispatch; a return refund cannot be approved on the available record.", "citations": ["POL-004 §1", "POL-004 §2"]}
    delivered_date = date.fromisoformat(order["delivered_at"][:10])
    is_electronics = any(word in order.get("item_description", "").lower() for word in ("bluetooth", "wireless", "speaker", "headphone", "earphone", "smartwatch", "controller", "microphone", "router", "webcam", "ssd", "power bank", "adapter", "fitness tracker", "smart bulb", "monitor"))
    if is_electronics and order_date >= date(2026, 12, 15):
        window = 21
        citations = ["POL-003 §1"]
    else:
        window = 30
        citations = ["POL-002 §2"]
    elapsed = (today - delivered_date).days
    ok = 0 <= elapsed <= window
    return {
        "eligible": ok,
        "return_window_days": window,
        "days_since_delivery": elapsed,
        "reason": f"Within the {window}-day return window." if ok else f"Outside the {window}-day return window ({elapsed} days since delivery).",
        "citations": citations,
    }


if __name__ == "__main__":
    for q in ("return window", "refund approval threshold", "electronics return after December 15", "lunar colony warranty"):
        result = search_policies(q)
        print("\n", q, "supported=", result["supported"], "citations=", result["citations"])
        for conflict in result["conflicts"]:
            print("CONFLICT:", conflict["title"], "->", conflict["resolution"])
