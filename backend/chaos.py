"""Bounded, deterministic chaos scenarios required by the assignment."""
from __future__ import annotations
from datetime import datetime, timezone
from db import get_connection

class TransientServiceError(Exception):
    def __init__(self, message: str = "Temporary simulated service outage", status_code: int = 503):
        super().__init__(message)
        self.status_code = status_code


def chaos_enabled() -> bool:
    conn = get_connection()
    try:
        row = conn.execute("SELECT setting_value FROM app_settings WHERE setting_key='chaos_enabled'").fetchone()
        return bool(row and row[0] == "1")
    finally:
        conn.close()


def set_chaos_enabled(enabled: bool) -> dict:
    conn = get_connection()
    try:
        with conn:
            conn.execute("INSERT INTO app_settings(setting_key,setting_value) VALUES('chaos_enabled',?) ON CONFLICT(setting_key) DO UPDATE SET setting_value=excluded.setting_value", ("1" if enabled else "0",))
            if enabled:
                # Each deliberate activation gets a fresh first-failure event.
                conn.execute("DELETE FROM chaos_events")
        return {"enabled": enabled, "message": f"Chaos mode {'enabled' if enabled else 'disabled'}."}
    finally:
        conn.close()


def inject_transient_503(order_id: str, operation: str) -> None:
    """ORD-028 fails once per chaos activation; bounded caller retry then succeeds."""
    if not chaos_enabled() or order_id != "ORD-028":
        return
    key = f"503:{order_id}:{operation}"
    now = datetime.now(timezone.utc).isoformat()
    conn = get_connection()
    should_fail = False
    try:
        with conn:
            row = conn.execute("SELECT attempts FROM chaos_events WHERE event_key=?", (key,)).fetchone()
            attempts = int(row[0]) if row else 0
            if attempts == 0:
                conn.execute("INSERT INTO chaos_events(event_key,attempts,state,updated_at) VALUES(?,1,'injected_once',?) ON CONFLICT(event_key) DO UPDATE SET attempts=1,state='injected_once',updated_at=excluded.updated_at", (key, now))
                should_fail = True
            else:
                conn.execute("UPDATE chaos_events SET attempts=attempts+1,state='recovered',updated_at=? WHERE event_key=?", (now, key))
    finally:
        conn.close()
    if should_fail:
        raise TransientServiceError("Simulated HTTP 503 for ORD-028 (one-time fault).")


def record_escalation(conn, order_id: str, operation_id: str, details: str) -> None:
    now = datetime.now(timezone.utc).isoformat()
    conn.execute(
        "INSERT INTO operations(operation_id,order_id,operation_type,state,details,created_at) VALUES(?,?,?,?,?,?)",
        (operation_id, order_id, "refund_saga", "needs_escalation", details, now),
    )
