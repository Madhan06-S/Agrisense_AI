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

_FAST2SMS_URL = "https://www.fast2sms.com/dev/bulkV2"


def _fast2sms_send(numbers: str, message: str) -> dict:
    """POST to the Fast2SMS Bulk V2 endpoint and return a normalized result.

    Returns a dict with the same shape as the public send functions so callers
    that only check ``delivered`` do not need to know which kind of message
    went out.
    """
    api_key = settings.FAST2SMS_API_KEY
    if not api_key:
        logger.warning(
            "FAST2SMS_API_KEY is not configured. SMS was not delivered (console fallback)."
        )
        return _console_fallback(
            "SMS dispatch skipped: FAST2SMS_API_KEY is not configured."
        )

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

    try:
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
        logger.warning(
            "[SMS] Fast2SMS gateway response: %s. Using console fallback.", raw_msg
        )
        return _console_fallback(
            "SMS dispatch skipped: Fast2SMS returned a non-success response."
        )
    except Exception as e:
        logger.error("[SMS] Fast2SMS network error: %s. Using console fallback.", e)
        return _console_fallback(
            "SMS dispatch skipped: Fast2SMS request failed."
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

    result = _fast2sms_send(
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
    return _fast2sms_send(numbers=cleaned_phone, message=text)
