import logging

import requests
from app.core.config import settings

logger = logging.getLogger(__name__)


def _console_fallback(message: str) -> dict:
    return {
        "success": True,
        "delivered": False,
        "provenance": "fallback",
        "method": "console",
        "message": message,
    }


# ------------------------------------------------------------------ OnlineSMSService (current provider)
#
# No DLT sender ID is approved on this account yet, so every live attempt logs
# to console with the API error.  The code path is correct: once SMS_SENDER_ID
# is set to an approved 6-char header in .env, real SMS starts with no code
# change.  Fast2SMS was the previous provider and is fully removed.

_OLSMS_URL = "https://whitelabled.securesmsc.com/api/v2/sms/send"


def _send_sms(numbers: str, message: str) -> dict:
    """Dispatch one SMS through OnlineSMSService and return a normalized result.

    ``numbers`` is a 10-digit Indian mobile (no +91).  Both OTP and notification
    SMS go through this one function so the HTTP layer, auth, phone-cleaning and
    result shape are shared.
    """
    api_key = settings.ONLINESMS_API_KEY
    if not api_key:
        logger.warning("ONLINESMS_API_KEY not configured — console fallback.")
        return _console_fallback("SMS dispatch skipped: ONLINESMS_API_KEY not configured.")

    cleaned = numbers.replace("+91", "").replace("+", "").strip()
    first = cleaned.split(",")[0].strip()
    if not first.isdigit():
        logger.warning("OnlineSMSService: unclean number %r — console fallback.", cleaned)
        return _console_fallback("SMS dispatch skipped: unclean phone number.")

    sender_id = settings.SMS_SENDER_ID  # None is OK — API returns a clear error
    payload = {
        "sender_id": sender_id,
        "recipient": first,
        "message": message,
        "route": "transactional",
    }

    try:
        res = requests.post(
            _OLSMS_URL,
            json=payload,
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            timeout=10,
        )
        data = res.json()
        if res.status_code == 200 and data.get("return") is True:
            logger.info("[SMS] OnlineSMSService delivered to +91%s", first)
            return {
                "success": True,
                "delivered": True,
                "provenance": "live",
                "method": "sms",
                "message": f"SMS sent via OnlineSMSService to +91{first}.",
            }
        raw_msg = data.get("message", "SMS gateway error")
        if isinstance(raw_msg, list):
            raw_msg = raw_msg[0]
        logger.warning("[SMS] OnlineSMSService: %s — console fallback.", raw_msg)
        return _console_fallback(f"SMS dispatch skipped: {raw_msg}")
    except Exception as e:
        logger.error("[SMS] OnlineSMSService network error: %s — console fallback.", e)
        return _console_fallback("SMS dispatch skipped: network error.")


# ------------------------------------------------------------------ OTP path


def send_otp_sms(phone: str, otp: str) -> dict:
    """Sends a 6-digit OTP via OnlineSMSService. Console fallback when the API
    key is unset, the sender ID is not approved, or the network fails."""
    cleaned = phone.replace("+91", "").replace("+", "").strip()
    logger.info("[SMS] OTP for +91%s", cleaned)
    result = _send_sms(
        cleaned,
        f"{otp} is your AgriSense AI verification code. Valid for 5 minutes. "
        "Do not share it with anyone. - AgriSense AI",
    )
    if result.get("delivered"):
        logger.info("[SMS] OTP sent to +91%s", cleaned)
    return result


# ------------------------------------------------------------------ notification path


def send_notification_sms(phone: str, text: str) -> dict:
    """Sends a plain notification SMS (verbatim text) via OnlineSMSService."""
    cleaned = phone.replace("+91", "").replace("+", "").strip()
    if not cleaned:
        logger.warning("[SMS] No phone for notification SMS: %s", phone)
        return _console_fallback("SMS dispatch skipped: no phone.")
    logger.info("[SMS] Notification for +91%s", cleaned)
    return _send_sms(cleaned, text)
