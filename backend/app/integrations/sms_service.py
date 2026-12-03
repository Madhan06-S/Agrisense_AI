import logging
from typing import Optional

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


# ------------------------------------------------------------------ shared HTTP layer
#
# SMS delivery provider abstraction.  Both OTP and notification SMS go through
# the same send path so the HTTP layer, auth, phone-cleaning and result shape
# are shared.  The wired provider is chosen by which *PROVIDER / *_API_KEY
# settings are populated in Settings — currently Fast2SMS (legacy) and
# OnlineSMSService (current).
#
# OnlineSMSService:        whitelabled.securesmsc.com/api/v2
#   Auth:  Authorization: Bearer <API_KEY>
#   Send:  POST /sms/send   JSON body { "sender": "...", "to": "91xxxxxxxxxx",
#          "message": "..." }   →  {"return": true, "message": "...", "status": "0"}
#
# Fast2SMS (kept working / fallback):  www.fast2sms.com/dev/bulkV2
#   Auth:  authorization: <API_KEY>
#   Send:  POST /   JSON body { "route":"q", "message": "...", "language":"english",
#          "flash":0, "numbers":"xxxxxxxxxx" }   →  {"return": true, "status_code":200,
#          "message":"OK"}

_PROVIDER = "onlinesmsservice"  # set to "fast2sms" to keep using Fast2SMS

_OLSMS_URL = "https://whitelabled.securesmsc.com/api/v2/sms/send"
_FAST2SMS_URL = "https://www.fast2sms.com/dev/bulkV2"


def _send_sms(numbers: str, message: str) -> dict:
    """Dispatch one SMS through the configured provider and return a normalized
    result dict (same shape as _console_fallback so callers only check `delivered`).

    ``numbers`` is a comma-free string of 10-digit Indian mobile numbers; the
    provider layer is responsible for formatting each provider's expected number
    shape.
    """
    api_key = settings.ONLINESMS_API_KEY if _PROVIDER == "onlinesmsservice" else settings.FAST2SMS_API_KEY
    if not api_key:
        logger.warning(
            "%s_API_KEY is not configured. SMS was not delivered (console fallback).",
            ("ONLINESMS" if _PROVIDER == "onlinesmsservice" else "FAST2SMS"),
        )
        return _console_fallback(
            f"SMS dispatch skipped: {'ONLINESMS' if _PROVIDER == 'onlinesmsservice' else 'FAST2SMS'}_API_KEY is not configured."
        )

    try:
        if _PROVIDER == "onlinesmsservice":
            return _send_olsms(numbers, message, api_key)
        return _send_fast2sms(numbers, message, api_key)
    except Exception as e:
        logger.error("[SMS] %s network error: %s. Using console fallback.",
                     ("OnlineSMSService" if _PROVIDER == "onlinesmsservice" else "Fast2SMS"), e)
        return _console_fallback("SMS dispatch skipped: network error.")


def _send_olsms(numbers: str, message: str, api_key: str) -> dict:
    """POST to the OnlineSMSService single-SMS endpoint and return a normalized
    result.  The endpoint accepts a single number per call: we pick the first
    number in the comma-separated string on the assumption that every current
    call site sends exactly one recipient."""
    cleaned = numbers.replace("+91", "").replace("+", "").strip()
    first = cleaned.split(",")[0].strip()
    if not first.isdigit():
        logger.warning("[SMS] OnlineSMSService: unclean number %r — using console fallback.", cleaned)
        return _console_fallback("SMS dispatch skipped: unclean phone number.")

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }
    sender_id = settings.SMS_SENDER_ID
    if not sender_id:
        # No sender ID set yet — send with a bare payload; the provider will
        # either use the default sender ID on the account or surface a clearer
        # error we can read from the response.
        payload = {
            "recipient": first,
            "message": message,
            "route": "transactional",
        }
    else:
        payload = {
            "sender_id": sender_id,
            "recipient": first,
            "message": message,
            "route": "transactional",
        }

    res = requests.post(_OLSMS_URL, json=payload, headers=headers, timeout=10)
    data = res.json()

    # OnlineSMSService success shape: {"return": true, "message": "...", "status": "0"}
    if res.status_code == 200 and data.get("return") is True:
        logger.info("[SMS] OnlineSMSService accepted the message for +91%s", first)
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
    logger.warning("[SMS] OnlineSMSService gateway response: %s. Using console fallback.", raw_msg)
    return _console_fallback("SMS dispatch skipped: OnlineSMSService returned a non-success response.")


def _send_fast2sms(numbers: str, message: str, api_key: str) -> dict:
    """POST to the Fast2SMS Bulk V2 endpoint and return a normalized result."""
    headers = {
        "authorization": api_key,
        "Content-Type": "application/json",
    }
    payload = {
        "route": "q",
        "message": message,
        "language": "english",
        "flash": 0,
        "numbers": numbers,
    }

    res = requests.post(_FAST2SMS_URL, json=payload, headers=headers, timeout=10)
    data = res.json()
    if res.status_code == 200 and data.get("return") is True:
        logger.info("[SMS] Fast2SMS accepted the message for %s", numbers)
        return {
            "success": True,
            "delivered": True,
            "provenance": "live",
            "method": "sms",
            "message": f"SMS sent via Fast2SMS to +91{numbers}.",
        }
    raw_msg = data.get("message", "SMS gateway error")
    if isinstance(raw_msg, list):
        raw_msg = raw_msg[0]
    logger.warning("[SMS] Fast2SMS gateway response: %s. Using console fallback.", raw_msg)
    return _console_fallback(
        "SMS dispatch skipped: Fast2SMS returned a non-success response."
    )


# ------------------------------------------------------------------ OTP path (existing)


def send_otp_sms(phone: str, otp: str) -> dict:
    """
    Sends an OTP via Fast2SMS Bulk V2 API.
    Falls back to console log if the API key is unset, or the API or network fails.
    """
    cleaned_phone = phone.replace("+91", "").replace("+", "").strip()

    # Mask OTP in log
    logger.info("[SMS] Dispatching OTP for +91%s", cleaned_phone)

    result = _send_sms(
        numbers=cleaned_phone,
        message=(
            f"{otp} is your AgriSense AI verification code. Valid for 5 minutes. "
            "Do not share it with anyone. - AgriSense AI"
        ),
    )
    if result.get("delivered"):
        logger.info("[SMS] Sent OTP to +91%s", cleaned_phone)
    return result


# ------------------------------------------------------------------ notification path (new)


def send_notification_sms(phone: str, text: str) -> dict:
    """
    Sends a plain notification SMS to the farmer's registered phone via Fast2SMS.

    Unlike the OTP path, the message is passed through verbatim — callers build
    their own wording. Returns the same normalized result dict so callers can
    check ``delivered`` without knowing which Fast2SMS call was used.
    """
    cleaned_phone = phone.replace("+91", "").replace("+", "").strip()
    if not cleaned_phone:
        logger.warning("[SMS] send_notification_sms: no usable phone number: %s", phone)
        return _console_fallback("SMS dispatch skipped: no usable phone number.")

    logger.info("[SMS] Dispatching notification SMS for +91%s", cleaned_phone)
    return _send_sms(numbers=cleaned_phone, message=text)
