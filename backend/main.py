"""OpsLedger FastAPI application."""
from __future__ import annotations
from datetime import datetime, timezone
from pydantic import BaseModel, ConfigDict, Field
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from db import init_db, get_connection, get_table_counts
from config import CORS_ORIGINS
from chaos import chaos_enabled, set_chaos_enabled, TransientServiceError
from tools import ensure_approval_table, OrderLookupInput, RefundEligibilityInput, RefundExecutorInput, order_lookup, refund_eligibility, refund_executor
from search import search_policies
from agent import handle_chat

init_db()
ensure_approval_table()

app = FastAPI(title="OpsLedger API", description="Policy-aware customer support and refund operations", version="1.0.0")
app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_credentials=False, allow_methods=["GET","POST","OPTIONS"], allow_headers=["Content-Type","Authorization"])

class ChatInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    session_id: str | None = Field(default=None, max_length=128)
    message: str = Field(min_length=1, max_length=6000)

class ChaosInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    enabled: bool

@app.get("/")
def home():
    return {"message":"OpsLedger API is running", "docs":"/docs"}

@app.get("/health")
def health():
    return {"status":"healthy", "service":"OpsLedger", "chaos_enabled":chaos_enabled()}

@app.get("/api/stats")
def stats():
    return get_table_counts()

@app.get("/api/orders")
def get_orders():
    conn = get_connection()
    try:
        rows = conn.execute("""SELECT o.order_id,c.full_name AS customer,o.order_amount,o.currency,o.order_status,s.shipment_status,
            COALESCE((SELECT SUM(r.amount) FROM refunds r WHERE r.order_id=o.order_id AND r.status='succeeded'),0) AS refund_amount,
            COALESCE((SELECT r.status FROM refunds r WHERE r.order_id=o.order_id ORDER BY r.created_at DESC LIMIT 1),'none') AS refund_status
            FROM orders o JOIN customers c ON c.customer_id=o.customer_id JOIN shipments s ON s.order_id=o.order_id ORDER BY o.order_id""").fetchall()
        return [dict(row) for row in rows]
    finally:
        conn.close()

@app.get("/api/refunds")
def get_refunds():
    conn = get_connection()
    try:
        rows = conn.execute("SELECT refund_id,order_id,amount AS refund_amount,status AS refund_status,idempotency_key,created_at FROM refunds ORDER BY created_at DESC").fetchall()
        return [dict(row) for row in rows]
    finally:
        conn.close()

@app.post("/api/chat")
def chat(data: ChatInput):
    try:
        return handle_chat(data.session_id, data.message)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

@app.post("/api/tools/order_lookup")
def api_order_lookup(data: OrderLookupInput):
    try:
        return order_lookup(data)
    except TransientServiceError as exc:
        raise HTTPException(status_code=503, detail=str(exc))

@app.post("/api/tools/refund_eligibility")
def api_refund_eligibility(data: RefundEligibilityInput):
    try:
        return refund_eligibility(data)
    except TransientServiceError as exc:
        raise HTTPException(status_code=503, detail=str(exc))

@app.post("/api/tools/refund_executor")
def api_refund_executor(data: RefundExecutorInput):
    try:
        return refund_executor(data)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc))
    except TransientServiceError as exc:
        raise HTTPException(status_code=503, detail=str(exc))

@app.get("/api/policies/search")
def api_policy_search(q: str, top_k: int = 8):
    if not 1 <= top_k <= 20:
        raise HTTPException(status_code=422, detail="top_k must be between 1 and 20")
    return search_policies(q, top_k)

@app.get("/api/approvals")
def list_approvals():
    conn = get_connection()
    try:
        rows = conn.execute("""SELECT a.approval_id,a.order_id,c.full_name AS customer,a.amount,a.status,a.created_at,a.decision_note
            FROM refund_approvals a JOIN orders o ON o.order_id=a.order_id JOIN customers c ON c.customer_id=o.customer_id
            WHERE a.status='pending_human_approval' ORDER BY a.created_at DESC""").fetchall()
        return [dict(r) for r in rows]
    finally:
        conn.close()

@app.post("/api/approvals/{approval_id}/confirm")
def confirm_approval(approval_id: str):
    conn = get_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        approval = conn.execute("SELECT * FROM refund_approvals WHERE approval_id=?", (approval_id,)).fetchone()
        if not approval:
            raise HTTPException(404, "Approval not found")
        if approval["status"] == "approved":
            conn.commit()
            return {"status":"success", "message":"This approval was already confirmed."}
        if approval["status"] != "pending_human_approval":
            raise HTTPException(409, "Approval is no longer pending")
        refund = conn.execute("SELECT * FROM refunds WHERE idempotency_key=?", (approval["idempotency_key"],)).fetchone()
        if not refund:
            raise HTTPException(409, "Associated refund not found")
        if refund["status"] == "processing" or (approval["decision_note"] and "CHAOS_ESCALATION" in approval["decision_note"]):
            raise HTTPException(409, "Payment outcome is uncertain. Reconcile the payment processor before confirming; no automatic retry is allowed.")
        if refund["status"] != "pending":
            raise HTTPException(409, "Associated refund is not pending")
        now = datetime.now(timezone.utc).isoformat()
        updated = conn.execute("UPDATE refunds SET status='succeeded' WHERE idempotency_key=? AND status='pending'", (approval["idempotency_key"],))
        if updated.rowcount != 1:
            raise HTTPException(409, "Refund state changed before confirmation")
        conn.execute("UPDATE refund_approvals SET status='approved',decided_at=?,decision_note='Confirmed by human reviewer in simulated payment ledger' WHERE approval_id=?", (now, approval_id))
        conn.commit()
        return {"status":"success", "message":"Refund confirmed in the simulated ledger. No external payment processor was called."}
    except HTTPException:
        conn.rollback(); raise
    except Exception:
        conn.rollback(); raise
    finally:
        conn.close()

@app.post("/api/approvals/{approval_id}/cancel")
def cancel_approval(approval_id: str):
    conn = get_connection()
    try:
        conn.execute("BEGIN IMMEDIATE")
        approval = conn.execute("SELECT * FROM refund_approvals WHERE approval_id=?", (approval_id,)).fetchone()
        if not approval:
            raise HTTPException(404, "Approval not found")
        if approval["status"] == "rejected":
            conn.commit()
            return {"status":"cancelled", "message":"This approval was already cancelled."}
        if approval["status"] != "pending_human_approval":
            raise HTTPException(409, "Approval is no longer pending")
        refund = conn.execute("SELECT * FROM refunds WHERE idempotency_key=?", (approval["idempotency_key"],)).fetchone()
        if not refund or refund["status"] != "pending":
            raise HTTPException(409, "Refund outcome is not safely cancellable; reconcile it before changing state.")
        now = datetime.now(timezone.utc).isoformat()
        conn.execute("UPDATE refunds SET status='failed' WHERE idempotency_key=? AND status='pending'", (approval["idempotency_key"],))
        conn.execute("UPDATE refund_approvals SET status='rejected',decided_at=?,decision_note='Cancelled by human reviewer; simulated ledger request voided' WHERE approval_id=?", (now, approval_id))
        conn.commit()
        return {"status":"cancelled", "message":"Refund request cancelled. No money was issued."}
    except HTTPException:
        conn.rollback(); raise
    except Exception:
        conn.rollback(); raise
    finally:
        conn.close()

@app.get("/api/chaos")
def get_chaos():
    return {"enabled":chaos_enabled()}

@app.post("/api/chaos/toggle")
def toggle_chaos(data: ChaosInput):
    return set_chaos_enabled(data.enabled)
