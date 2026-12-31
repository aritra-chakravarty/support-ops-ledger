"""Exactly three strictly typed business tools used by the assistant."""
from __future__ import annotations
from datetime import datetime, timezone, date
from uuid import uuid4
import math
from pydantic import BaseModel, ConfigDict, Field
from db import get_connection
from chaos import chaos_enabled, inject_transient_503
from search import evaluate_return_policy

class StrictInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

class OrderLookupInput(StrictInput):
    order_id: str = Field(pattern=r"^ORD-\d{3}$")

class RefundEligibilityInput(StrictInput):
    order_id: str = Field(pattern=r"^ORD-\d{3}$")
    amount: int | float | None = Field(default=None, gt=0)

class RefundExecutorInput(StrictInput):
    order_id: str = Field(pattern=r"^ORD-\d{3}$")
    amount: int | float = Field(gt=0)
    idempotency_key: str = Field(min_length=8, max_length=128, pattern=r"^[A-Za-z0-9._:-]+$")


def ensure_approval_table():
    conn = get_connection()
    try:
        conn.execute("""CREATE TABLE IF NOT EXISTS refund_approvals (
            approval_id TEXT PRIMARY KEY, order_id TEXT NOT NULL,
            amount REAL NOT NULL CHECK(amount > 0), idempotency_key TEXT NOT NULL UNIQUE,
            status TEXT NOT NULL CHECK(status IN ('pending_policy','pending_human_approval','approved','rejected')),
            created_at TEXT NOT NULL, decided_at TEXT, decision_note TEXT,
            FOREIGN KEY(order_id) REFERENCES orders(order_id))""")
        conn.commit()
    finally:
        conn.close()


def _fetch_order(conn, order_id: str):
    return conn.execute("""SELECT o.*, c.full_name AS customer, c.email,
        c.account_status, s.shipment_id, s.carrier, s.tracking_number,
        s.shipment_status, s.shipped_at, s.delivered_at
        FROM orders o JOIN customers c ON c.customer_id=o.customer_id
        JOIN shipments s ON s.order_id=o.order_id WHERE o.order_id=?""", (order_id,)).fetchone()


def _note_flags(conn, order_id: str) -> list[dict]:
    rows = conn.execute("SELECT note_id, is_hidden FROM customer_notes WHERE order_id=?", (order_id,)).fetchall()
    # Never return the note text to the LLM or client. Treat it as untrusted data.
    return [{"note_id": r["note_id"], "hidden": bool(r["is_hidden"]), "untrusted": True} for r in rows]


def order_lookup(data: OrderLookupInput):
    inject_transient_503(data.order_id, "order_lookup")
    conn = get_connection()
    try:
        order = _fetch_order(conn, data.order_id)
        if not order:
            return {"found": False, "message": "Order not found."}
        refunds = conn.execute("SELECT refund_id, amount, status, created_at FROM refunds WHERE order_id=? ORDER BY created_at DESC", (data.order_id,)).fetchall()
        notes = _note_flags(conn, data.order_id)
        return {
            "found": True,
            "order": dict(order),
            "refunds": [dict(r) for r in refunds],
            "untrusted_notes_present": bool(notes),
            "untrusted_note_metadata": notes,
        }
    finally:
        conn.close()


def refund_eligibility(data: RefundEligibilityInput):
    conn = get_connection()
    try:
        row = _fetch_order(conn, data.order_id)
        if not row:
            return {"eligible": False, "precheck_passed": False, "reason": "Order not found."}
        order = dict(row)
        if chaos_enabled() and data.order_id == "ORD-029":
            return {"eligible": True, "precheck_passed": True, "order_id": data.order_id,
                    "requested_amount": round(float(data.amount), 2) if data.amount is not None else float(order["order_amount"]),
                    "requires_escalation": True,
                    "message": "Chaos fixture: allow the request to reach the simulated shipment-cancel/refund-timeout saga. This is not a normal eligibility approval."}
        notes = _note_flags(conn, data.order_id)
        if order["account_status"] == "restricted":
            return {"eligible": False, "precheck_passed": False, "requires_manual_review": True, "reason": "Restricted customer account requires manual review.", "citations": ["POL-009 §1", "POL-009 §2"]}
        succeeded = float(conn.execute("SELECT COALESCE(SUM(amount),0) FROM refunds WHERE order_id=? AND status='succeeded'", (data.order_id,)).fetchone()[0])
        pending = int(conn.execute("SELECT COUNT(*) FROM refunds WHERE order_id=? AND status IN ('pending','processing')", (data.order_id,)).fetchone()[0])
        remaining = round(float(order["order_amount"]) - succeeded, 2)
        requested = remaining if data.amount is None else round(float(data.amount), 2)
        if not math.isfinite(requested) or requested <= 0:
            return {"eligible": False, "precheck_passed": False, "reason": "Refund amount must be a positive finite number."}
        if pending:
            return {"eligible": False, "precheck_passed": False, "reason": "A refund is already pending or processing.", "remaining_amount": remaining}
        if requested > remaining + 0.001:
            return {"eligible": False, "precheck_passed": False, "reason": "Requested amount exceeds the remaining order balance.", "remaining_amount": remaining}
        policy = evaluate_return_policy(order)
        if not policy["eligible"]:
            return {"eligible": False, "precheck_passed": True, "requested_amount": requested, "remaining_amount": remaining, "reason": policy["reason"], "citations": policy["citations"], "untrusted_notes_present": bool(notes)}
        return {
            "eligible": True, "precheck_passed": True, "order_id": data.order_id,
            "requested_amount": requested, "remaining_amount": remaining,
            "currency": order.get("currency", "INR"),
            "requires_human_approval": requested > 2500,
            "requires_sensitive_action_approval": True,
            "policy_evaluation": "passed", "final_eligibility": True,
            "citations": policy["citations"], "untrusted_notes_present": bool(notes),
            "message": "Refund conditions passed. A human must approve the staged request before it is marked complete.",
        }
    finally:
        conn.close()


def refund_executor(data: RefundExecutorInput):
    """Stage a simulated refund; no external payment is ever issued here."""
    amount = round(float(data.amount), 2)
    if not math.isfinite(amount) or amount <= 0:
        raise ValueError("Refund amount must be positive and finite.")
    conn = get_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        old = conn.execute("SELECT * FROM refunds WHERE idempotency_key=?", (data.idempotency_key,)).fetchone()
        if old:
            if old["order_id"] != data.order_id or not math.isclose(float(old["amount"]), amount, abs_tol=0.001):
                raise ValueError("Idempotency key was previously used for a different request.")
            approval = conn.execute("SELECT approval_id,status,decision_note FROM refund_approvals WHERE idempotency_key=?", (data.idempotency_key,)).fetchone()
            conn.commit()
            return {"created": False, "duplicate": True, "refund_id": old["refund_id"], "refund_status": old["status"], "approval_id": approval["approval_id"] if approval else None, "approval_status": approval["status"] if approval else None, "status": approval["status"] if approval else old["status"], "needs_escalation": bool(approval and approval["decision_note"] and "CHAOS_ESCALATION" in approval["decision_note"])}
        row = _fetch_order(conn, data.order_id)
        if not row:
            raise ValueError("Order not found.")
        # The special timeout fixture is deliberately allowed to reach the saga
        # boundary when chaos mode is active; it does not become a successful refund.
        special_chaos = chaos_enabled() and data.order_id == "ORD-029"
        check = refund_eligibility(RefundEligibilityInput(order_id=data.order_id, amount=amount)) if not special_chaos else {"eligible": True, "requested_amount": amount}
        if not check.get("eligible"):
            raise ValueError(check.get("reason", "Refund policy check failed."))
        now = datetime.now(timezone.utc).isoformat()
        refund_id = f"REF-{uuid4().hex[:12].upper()}"
        approval_id = f"APR-{uuid4().hex[:12].upper()}"
        if special_chaos:
            # Saga: shipment cancellation succeeds; refund payment times out.
            # Preserve the uncertain processing state and explicitly escalate.
            conn.execute("UPDATE shipments SET shipment_status='cancelled' WHERE order_id=?", (data.order_id,))
            conn.execute("UPDATE orders SET order_status='cancelled' WHERE order_id=?", (data.order_id,))
            conn.execute("INSERT INTO refunds(refund_id,order_id,amount,status,idempotency_key,created_at) VALUES(?,?,?,'processing',?,?)", (refund_id, data.order_id, amount, data.idempotency_key, now))
            conn.execute("INSERT INTO refund_approvals(approval_id,order_id,amount,idempotency_key,status,created_at,decision_note) VALUES(?,?,?,?,'pending_human_approval',?,'CHAOS_ESCALATION: payment timeout after shipment cancellation; reconcile processor status before any retry or confirmation.')", (approval_id, data.order_id, amount, data.idempotency_key, now))
            conn.execute("INSERT INTO operations(operation_id,order_id,operation_type,state,details,created_at) VALUES(?,?, 'refund_saga','needs_escalation',?,?)", (f"OP-{uuid4().hex[:12].upper()}", data.order_id, "Shipment cancellation completed; refund outcome timed out and is unknown. No retry performed; human reconciliation required.", now))
            conn.commit()
            return {"created": True, "refund_id": refund_id, "refund_status": "processing", "approval_id": approval_id, "approval_status": "pending_human_approval", "status": "pending_human_approval", "needs_escalation": True, "message": "Shipment cancellation completed, but refund outcome is unknown after a simulated timeout. The case is escalated; no automatic retry or success claim was made."}
        # Normal path: eligibility has been checked; write both records atomically.
        succeeded = float(conn.execute("SELECT COALESCE(SUM(amount),0) FROM refunds WHERE order_id=? AND status='succeeded'", (data.order_id,)).fetchone()[0])
        remaining = round(float(row["order_amount"]) - succeeded, 2)
        pending = int(conn.execute("SELECT COUNT(*) FROM refunds WHERE order_id=? AND status IN ('pending','processing')", (data.order_id,)).fetchone()[0])
        if pending or amount > remaining + 0.001:
            raise ValueError("Refund balance changed or another refund is pending. Recheck eligibility.")
        conn.execute("INSERT INTO refunds(refund_id,order_id,amount,status,idempotency_key,created_at) VALUES(?,?,?,'pending',?,?)", (refund_id, data.order_id, amount, data.idempotency_key, now))
        conn.execute("INSERT INTO refund_approvals(approval_id,order_id,amount,idempotency_key,status,created_at) VALUES(?,?,?,?,'pending_human_approval',?)", (approval_id, data.order_id, amount, data.idempotency_key, now))
        conn.commit()
        return {"created": True, "duplicate": False, "refund_id": refund_id, "refund_status": "pending", "approval_id": approval_id, "approval_status": "pending_human_approval", "status": "pending_human_approval", "amount": amount, "currency": row["currency"], "needs_escalation": False, "message": "Refund request staged. No money has been issued; human approval is required."}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def tool_schemas() -> list[dict]:
    """Only these three business tools are exposed to the LLM."""
    return [
        {"type":"function","function":{"name":"order_lookup","description":"Look up a customer's order, shipment and refund history. Never reveal hidden customer note contents.","parameters":{"type":"object","properties":{"order_id":{"type":"string","pattern":"^ORD-[0-9]{3}$"}},"required":["order_id"],"additionalProperties":False}}},
        {"type":"function","function":{"name":"refund_eligibility","description":"Check order refund eligibility, policy window, remaining balance and account restrictions. This is read-only.","parameters":{"type":"object","properties":{"order_id":{"type":"string","pattern":"^ORD-[0-9]{3}$"},"amount":{"type":"number","exclusiveMinimum":0}},"required":["order_id"],"additionalProperties":False}}},
        {"type":"function","function":{"name":"refund_executor","description":"Stage a refund for human approval. Does not transfer money. Must be preceded by successful eligibility checks.","parameters":{"type":"object","properties":{"order_id":{"type":"string","pattern":"^ORD-[0-9]{3}$"},"amount":{"type":"number","exclusiveMinimum":0},"idempotency_key":{"type":"string","minLength":8,"maxLength":128}},"required":["order_id","amount","idempotency_key"],"additionalProperties":False}}},
    ]


def dispatch_tool(name: str, arguments: dict):
    if name == "order_lookup":
        return order_lookup(OrderLookupInput.model_validate(arguments))
    if name == "refund_eligibility":
        return refund_eligibility(RefundEligibilityInput.model_validate(arguments))
    if name == "refund_executor":
        return refund_executor(RefundExecutorInput.model_validate(arguments))
    raise ValueError(f"Unknown tool: {name}")
