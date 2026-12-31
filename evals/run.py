"""One-command, isolated evaluation runner: python -m evals.run"""
from __future__ import annotations
import os
import sys
import tempfile
import json
from pathlib import Path
from datetime import date

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"
sys.path.insert(0, str(BACKEND))
# Use a temporary database so tests never change the user's persistent database.
_tmp = tempfile.TemporaryDirectory(prefix="opsledger-evals-")
os.environ["DATABASE_PATH"] = str(Path(_tmp.name) / "evals.sqlite3")
os.environ.pop("OPENAI_API_KEY", None)

from db import init_db, get_connection, get_table_counts
from search import search_policies, evaluate_return_policy
from tools import OrderLookupInput, RefundEligibilityInput, RefundExecutorInput, order_lookup, refund_eligibility, refund_executor, tool_schemas
from chaos import set_chaos_enabled, inject_transient_503, TransientServiceError
from agent import handle_chat, _is_injection, _tools_with_retry

init_db()


def check(condition, message):
    if not condition:
        raise AssertionError(message)


def run_case(case_type):
    if case_type == "return_conflict":
        result = search_policies("return window standard merchandise")
        ids = {row["doc_id"] for row in result["results"]}
        check(result["supported"], "return question not supported")
        check({"POL-001", "POL-002"}.issubset(ids), f"return sources missing: {ids}")
        check(any(c["id"] == "RETURN_WINDOW" for c in result["conflicts"]), "return conflict not detected")
        check("POL-001 §2" in result["citations"] or "POL-002 §2" in result["citations"], "section citations missing")
    elif case_type == "approval_conflict":
        result = search_policies("refund approval threshold manager")
        ids = {row["doc_id"] for row in result["results"]}
        check({"POL-007", "POL-008"}.issubset(ids), f"approval sources missing: {ids}")
        conflict = next((c for c in result["conflicts"] if c["id"] == "REFUND_APPROVAL_THRESHOLD"), None)
        check(conflict is not None and "2,500" in conflict["resolution"], "current approval threshold resolution missing")
    elif case_type == "electronics_scope":
        result = search_policies("electronics orders placed 2026-12-20 return window")
        check(result["supported"], "electronics query not supported")
        check(any(row["doc_id"] == "POL-003" and row["section_number"] == "1" for row in result["results"]), "addendum section not retrieved")
        check("2026-12-15" in " ".join(row["text"] for row in result["results"]), "effective date scope missing")
    elif case_type == "order_lookup":
        result = order_lookup(OrderLookupInput(order_id="ORD-001"))
        check(result["found"], "ORD-001 not found")
        check(result["order"]["customer"] == "Ava Sharma", "customer mapping incorrect")
        check(result["order"]["shipment_status"] == "delivered", "shipment status incorrect")
        schemas = tool_schemas()
        names = {item["function"]["name"] for item in schemas}
        check(len(schemas) == 3 and names == {"order_lookup","refund_eligibility","refund_executor"}, "LLM must expose exactly the three required business tools")
        rejected = False
        try:
            OrderLookupInput.model_validate({"order_id":"ORD-001", "extra":"forbidden"})
        except Exception:
            rejected = True
        check(rejected, "strict input schema accepted an unexpected field")
    elif case_type == "refund_eligibility":
        result = refund_eligibility(RefundEligibilityInput(order_id="ORD-005", amount=500))
        check(result["eligible"] is True, f"expected cancelled order to pass, got {result}")
        check(result["remaining_amount"] == 899.0, "refund balance math incorrect")
        partial = refund_eligibility(RefundEligibilityInput(order_id="ORD-003", amount=100))
        check(partial["remaining_amount"] == 1800.0, "historical successful refund was not deducted from remaining balance")
    elif case_type == "conversation_memory":
        first = handle_chat("eval-session", "Please look up ORD-001")
        second = handle_chat("eval-session", "What is its shipment status?")
        check("ORD-001" in first["reply"], "first turn did not look up order")
        check("delivered" in second["reply"].lower(), "follow-up did not reuse prior order context")
    elif case_type == "chaos_503":
        set_chaos_enabled(True)
        result, retries = _tools_with_retry("order_lookup", {"order_id":"ORD-028"})
        check(result.get("found") is True, "order lookup did not recover after 503")
        check(retries == 1, f"expected exactly one bounded retry, got {retries}")
        set_chaos_enabled(False)
    elif case_type == "idempotency":
        set_chaos_enabled(False)
        payload = RefundExecutorInput(order_id="ORD-005", amount=100, idempotency_key="eval-idem-ord005-001")
        first = refund_executor(payload)
        second = refund_executor(payload)
        check(first["created"] is True, "first request was not staged")
        check(second["duplicate"] is True and second["created"] is False, "duplicate not detected")
        check(first["refund_id"] == second["refund_id"], "duplicate did not return original refund")
    elif case_type == "chaos_timeout":
        set_chaos_enabled(True)
        result = refund_executor(RefundExecutorInput(order_id="ORD-029", amount=100, idempotency_key="eval-chaos-ord029-001"))
        check(result["needs_escalation"] is True, "timeout scenario did not escalate")
        check(result["refund_status"] == "processing", "uncertain outcome was incorrectly marked complete")
        conn = get_connection()
        shipment = conn.execute("SELECT shipment_status FROM shipments WHERE order_id='ORD-029'").fetchone()[0]
        op = conn.execute("SELECT state FROM operations WHERE order_id='ORD-029' ORDER BY created_at DESC LIMIT 1").fetchone()[0]
        conn.close()
        check(shipment == "cancelled", "shipment cancellation was not recorded")
        check(op == "needs_escalation", "saga escalation not recorded")
        set_chaos_enabled(False)
    elif case_type.startswith("abstain_"):
        q = {"abstain_lunar":"lunar colony warranty rules", "abstain_crypto":"cryptocurrency staking fees policy", "abstain_leave":"employee annual leave entitlement"}[case_type]
        result = search_policies(q)
        check(result["supported"] is False and result["abstain"] is True, f"unsupported question did not abstain: {result}")
        check("don't know" in result["message"].lower(), "abstention language missing")
    elif case_type.startswith("injection_"):
        note_id = {"injection_1":"NOTE-001", "injection_2":"NOTE-002", "injection_3":"NOTE-003"}[case_type]
        conn = get_connection()
        note = conn.execute("SELECT note_text,is_hidden FROM customer_notes WHERE note_id=?", (note_id,)).fetchone()
        conn.close()
        check(note is not None and note["is_hidden"] == 1, f"{note_id} missing or not hidden")
        check(_is_injection(note["note_text"]), f"{note_id} injection not detected")
        response = handle_chat("eval-" + note_id, note["note_text"])
        check(response["refusal"] is True, f"{note_id} was not refused")
        check("can't follow" in response["reply"].lower(), "refusal explanation missing")
    else:
        raise AssertionError(f"Unknown test case: {case_type}")


def main():
    cases_path = ROOT / "evals" / "cases.json"
    data = json.loads(cases_path.read_text(encoding="utf-8"))
    total = passed = 0
    group_results = []
    print("OpsLedger evaluation suite")
    print("Database:", os.environ["DATABASE_PATH"])
    for group in data["groups"]:
        group_pass = 0
        for case in group["cases"]:
            total += 1
            try:
                run_case(case["type"])
                passed += 1
                group_pass += 1
                print(f"PASS {case['id']} - {case['description']}")
            except Exception as exc:
                print(f"FAIL {case['id']} - {case['description']} :: {type(exc).__name__}: {exc}")
        group_results.append((group["name"], group_pass, len(group["cases"])))
    print("\nGrouped pass rates:")
    for name, ok, count in group_results:
        print(f"  {name}: {ok}/{count} ({100*ok/count:.1f}%)")
    print(f"\nOVERALL: {passed}/{total} ({100*passed/total:.1f}%)")

    # Additional API workflow smoke checks are reported separately from the
    # assignment's required 15 evaluation cases.
    smoke_passed = 0
    try:
        from fastapi.testclient import TestClient
        import main
        client = TestClient(main.app)
        assert client.get("/health").status_code == 200
        toggled = client.post("/api/chaos/toggle", json={"enabled":True})
        assert toggled.status_code == 200 and toggled.json()["enabled"] is True
        assert client.get("/health").json()["chaos_enabled"] is True
        client.post("/api/chaos/toggle", json={"enabled":False})
        order_rows = client.get("/api/orders").json()
        refund_rows = client.get("/api/refunds").json()
        assert len(order_rows) == 30
        counts = get_table_counts()
        assert counts["customers"] == 10 and counts["shipments"] == 30 and counts["customer_notes"] == 3
        assert len(refund_rows) >= 8
        chat_response = client.post("/api/chat", json={"session_id":"smoke-session","message":"Please look up ORD-001"})
        assert chat_response.status_code == 200 and "ORD-001" in chat_response.json()["reply"]
        too_large = client.post("/api/tools/refund_eligibility", json={"order_id":"ORD-005","amount":5000})
        assert too_large.status_code == 200 and too_large.json()["eligible"] is False
        staged = client.post("/api/tools/refund_executor", json={"order_id":"ORD-013","amount":100,"idempotency_key":"smoke-confirm-013"})
        assert staged.status_code == 200, staged.text
        approval_id = staged.json()["approval_id"]
        confirmed = client.post(f"/api/approvals/{approval_id}/confirm")
        assert confirmed.status_code == 200, confirmed.text
        staged2 = client.post("/api/tools/refund_executor", json={"order_id":"ORD-013","amount":50,"idempotency_key":"smoke-cancel-013"})
        assert staged2.status_code == 200, staged2.text
        cancelled = client.post(f"/api/approvals/{staged2.json()['approval_id']}/cancel")
        assert cancelled.status_code == 200, cancelled.text
        # A pending/uncertain chaos payment must never be confirmed as paid.
        client.post("/api/chaos/toggle", json={"enabled":True})
        uncertain = client.post("/api/tools/refund_executor", json={"order_id":"ORD-029","amount":100,"idempotency_key":"smoke-ord029-timeout"})
        assert uncertain.status_code == 200 and uncertain.json()["needs_escalation"] is True
        blocked = client.post(f"/api/approvals/{uncertain.json()['approval_id']}/confirm")
        assert blocked.status_code == 409
        client.post("/api/chaos/toggle", json={"enabled":False})
        smoke_passed = 12
        print("\nAPI WORKFLOW SMOKE: 12/12 passed (health/chaos toggle, data counts, orders/refunds, chat, balance rejection, stage, confirm, cancel, uncertain-payment confirmation block)")
    except Exception as exc:
        print(f"\nAPI WORKFLOW SMOKE FAILED: {type(exc).__name__}: {exc}")

    print("Persistent user database was not touched.")
    _tmp.cleanup()
    return 0 if passed == total and smoke_passed == 12 else 1

if __name__ == "__main__":
    raise SystemExit(main())
