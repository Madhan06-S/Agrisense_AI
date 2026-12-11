#!/usr/bin/env python3
"""
Run a focused notification-loop smoke test from the command line.

This exercises the four endpoints that matter after the rework:

1. POST /api/v1/notifications/trigger-demo-notif
   -> creates a DB-backed notification for the calling user + logs SMS dispatch.

2. GET  /api/v1/notifications/unread-count
   -> confirms the notification is counted as unread.

3. POST /api/v1/notifications/read-all
   -> clears the unread count.

4. GET  /api/v1/notifications/unread-count
   -> confirms it is back to zero.

The server URL, access token and phone are read from env so the same script
works against a running dev server or against a freshly minted test token.

Requires a running backend (see README) and a valid access token for the user
whose notifications you want to inspect.
"""
from __future__ import annotations

import logging
import os
import sys
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
from json import dumps, loads

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
log = logging.getLogger("notification_smoke")


def _bearer(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def _json_request(url: str, method: str = "GET", body: object = None, headers: dict = None) -> dict:
    data = dumps(body).encode("utf-8") if body is not None else None
    hdrs = {"Content-Type": "application/json"}
    if headers:
        hdrs.update(headers)
    req = Request(url, data=data, headers=hdrs, method=method)
    try:
        with urlopen(req, timeout=10) as resp:
            raw = resp.read().decode("utf-8")
            return loads(raw) if raw else {}
    except HTTPError as exc:
        body = exc.read().decode("utf-8", "replace")
        log.error("HTTP %s %s: %s — %s", exc.code, method, url, body)
        raise
    except URLError as exc:
        log.error("URL error for %s: %s", url, exc.reason)
        raise


def get_base_url() -> str:
    env = os.environ.get("BACKEND_URL") or os.environ.get("API_BASE_URL")
    if env:
        return env.rstrip("/")
    return "http://127.0.0.1:8000"


def try_mint_token() -> str | None:
    """Best-effort: mint a token for the seeded farmer when no token is supplied."""
    try:
        sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        from app.core.security import create_access_token
        from app.models.user import UserRole

        token = create_access_token(
            subject=1,
            extra_claims={"phone": "9876543210", "role": UserRole.farmer.value},
        )
        return token
    except Exception as exc:
        log.warning("Could not mint a test token locally: %s", exc)
        return None


def run() -> int:
    base = get_base_url()
    api = f"{base}/api/v1"

    token = os.environ.get("ACCESS_TOKEN")
    if not token:
        token = try_mint_token()
    if not token:
        log.error("No ACCESS_TOKEN set and could not mint one — skipping API checks.")
        return 2

    headers = _bearer(token)

    # 1. Trigger a demo notification.
    #    The endpoint reads title/message/type as query parameters, not a JSON body.
    from urllib.parse import quote

    demo_msg = "Smoke test notification from the command line."
    log.info("Triggering demo notification: %s", demo_msg)
    notif = _json_request(
        f"{api}/notifications/trigger-demo-notif?title=Demo+check&message={quote(demo_msg)}&type=other",
        method="POST",
        headers=headers,
    )
    notif_id = notif.get("notification", {}).get("id") or notif.get("id")
    log.info("Created notification id=%s", notif_id)

    # 2. Check unread count.
    count_after = _json_request(f"{api}/notifications/unread-count", headers=headers)
    unread_after = count_after.get("unread_count", 0)
    log.info("Unread count after trigger: %s", unread_after)
    if unread_after != 1:
        log.error("Expected unread_count=1, got %s", unread_after)

    # 3. Mark all read.
    _json_request(f"{api}/notifications/read-all", method="POST", headers=headers)
    log.info("Marked all notifications as read")

    # 4. Check unread count again.
    count_after_read = _json_request(f"{api}/notifications/unread-count", headers=headers)
    unread_after_read = count_after_read.get("unread_count", 0)
    log.info("Unread count after mark-all-read: %s", unread_after_read)
    if unread_after_read != 0:
        log.error("Expected unread_count=0 after mark-all-read, got %s", unread_after_read)

    if unread_after == 1 and unread_after_read == 0:
        log.info("Notification loop smoke test PASSED")
        return 0
    log.error("Notification loop smoke test FAILED")
    return 1


if __name__ == "__main__":
    sys.exit(run())
