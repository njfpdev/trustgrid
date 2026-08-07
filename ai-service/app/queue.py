"""
Pending-review persistence for LLM-generated executive briefs and fraud
narratives. Nothing produced here is ever sent anywhere automatically - it
lands here, status='draft_pending_human_review', and stays that way until an
operator/admin approves or rejects it via the Node API's /api/reviews routes
(which share the same Postgres table when DATABASE_URL is configured).

Two backends:
- Postgres (production): DATABASE_URL is set, writes go straight into the
  `pending_reviews` table the Node API also reads from.
- JSONL file (local/offline testing, e.g. this environment where no Postgres
  server is reachable): appends to a local file so daily_monitor.py's queue
  behaviour can still be exercised and verified end-to-end.
"""
import json
import os
import uuid
from datetime import datetime, timezone

from app.config import DATABASE_URL, PENDING_REVIEW_QUEUE_PATH


def _pg_enqueue(kind: str, site_id, payload: dict):
    import psycopg2
    conn = psycopg2.connect(DATABASE_URL)
    try:
        with conn.cursor() as cur:
            cur.execute(
                "INSERT INTO pending_reviews (kind, site_id, payload) VALUES (%s, %s, %s) "
                "RETURNING review_id, status, created_at",
                (kind, site_id, json.dumps(payload)),
            )
            review_id, status, created_at = cur.fetchone()
        conn.commit()
        return {"review_id": str(review_id), "status": status, "created_at": created_at.isoformat()}
    finally:
        conn.close()


def _file_enqueue(kind: str, site_id, payload: dict):
    os.makedirs(os.path.dirname(PENDING_REVIEW_QUEUE_PATH), exist_ok=True)
    record = {
        "review_id": str(uuid.uuid4()),
        "kind": kind,
        "site_id": site_id,
        "payload": payload,
        "status": "draft_pending_human_review",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    with open(PENDING_REVIEW_QUEUE_PATH, "a") as f:
        f.write(json.dumps(record) + "\n")
    return record


def enqueue_for_review(kind: str, payload: dict, site_id=None) -> dict:
    assert kind in ("executive_brief", "fraud_narrative")
    if DATABASE_URL:
        try:
            return _pg_enqueue(kind, site_id, payload)
        except Exception as exc:
            # Never lose an item because the DB happened to be unreachable -
            # fall back to the file queue and surface why.
            record = _file_enqueue(kind, site_id, payload)
            record["db_error"] = str(exc)
            return record
    return _file_enqueue(kind, site_id, payload)


def read_queue() -> list[dict]:
    """Local-file backend only - used by tests/daily_monitor.py to verify
    the queue actually filled, without needing a live Postgres."""
    if not os.path.exists(PENDING_REVIEW_QUEUE_PATH):
        return []
    items = []
    with open(PENDING_REVIEW_QUEUE_PATH) as f:
        for line in f:
            line = line.strip()
            if line:
                items.append(json.loads(line))
    return items
