import time
import random
import logging
from typing import Dict, Any, Optional
from datetime import datetime, timedelta
import redis
from app.core.config import settings
from app.integrations.sms_service import send_otp_sms

logger = logging.getLogger(__name__)

# Fallback in-memory store if Redis is unreachable in dev
_inmemory_otp: Dict[str, str] = {}
_inmemory_attempts: Dict[str, int] = {}
_inmemory_expires: Dict[str, float] = {}

# Send-rate limiting: protects the live SMS provider key from being drained
_inmemory_cooldown: Dict[str, float] = {}
_inmemory_daily: Dict[str, int] = {}


def _blocked_send(reason: str, retry_after: int, message: str) -> Dict[str, Any]:
    return {
        "allowed": False,
        "reason": reason,
        "retry_after": max(int(retry_after), 1),
        "message": message,
    }


def _seconds_until_tomorrow() -> int:
    now = datetime.utcnow()
    tomorrow = (now + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    return max(int((tomorrow - now).total_seconds()), 60)


def reserve_send_slot(phone: str) -> Dict[str, Any]:
    """
    Claims one OTP send slot for this phone number.

    Enforces OTP_RESEND_COOLDOWN_SECONDS between sends and
    OTP_MAX_SENDS_PER_PHONE_PER_DAY per calendar day (UTC), so repeated
    /auth/send-otp calls cannot drain a live SMS provider key.
    Returns {"allowed": bool, "reason": str|None, "retry_after": int, "message": str}.
    """
    cleaned = clean_phone_number(phone)
    cooldown = int(settings.OTP_RESEND_COOLDOWN_SECONDS or 0)
    cap = int(settings.OTP_MAX_SENDS_PER_PHONE_PER_DAY or 0)
    today = datetime.utcnow().strftime("%Y%m%d")

    r = get_redis_client()
    if r:
        daily_key = f"otp_daily:{cleaned}:{today}"
        used = int(r.get(daily_key) or 0)
        if cap > 0 and used >= cap:
            ttl = r.ttl(daily_key)
            return _blocked_send(
                "daily_cap",
                ttl if isinstance(ttl, int) and ttl > 0 else _seconds_until_tomorrow(),
                f"Daily OTP limit reached for this number ({cap} per day). Try again tomorrow.",
            )

        if cooldown > 0:
            cooldown_key = f"otp_cooldown:{cleaned}"
            # SET NX claims the slot atomically, so parallel requests cannot both send.
            if not r.set(cooldown_key, "1", ex=cooldown, nx=True):
                ttl = r.ttl(cooldown_key)
                wait = ttl if isinstance(ttl, int) and ttl > 0 else cooldown
                return _blocked_send(
                    "cooldown", wait, f"Please wait {wait} seconds before requesting another OTP."
                )

        if r.incr(daily_key) == 1:
            r.expire(daily_key, _seconds_until_tomorrow())
        return {"allowed": True, "reason": None, "retry_after": 0, "message": "ok"}

    # In-memory fallback (Redis unreachable in local dev)
    now = time.time()
    for key in [k for k in _inmemory_daily if not k.endswith(today)]:
        _inmemory_daily.pop(key, None)

    used = _inmemory_daily.get(f"{cleaned}:{today}", 0)
    if cap > 0 and used >= cap:
        return _blocked_send(
            "daily_cap",
            _seconds_until_tomorrow(),
            f"Daily OTP limit reached for this number ({cap} per day). Try again tomorrow.",
        )

    expires_at = _inmemory_cooldown.get(cleaned, 0.0)
    if cooldown > 0 and expires_at > now:
        wait = max(int(expires_at - now), 1)
        return _blocked_send(
            "cooldown", wait, f"Please wait {wait} seconds before requesting another OTP."
        )

    if cooldown > 0:
        _inmemory_cooldown[cleaned] = now + cooldown
    _inmemory_daily[f"{cleaned}:{today}"] = used + 1
    return {"allowed": True, "reason": None, "retry_after": 0, "message": "ok"}


def get_redis_client():
    try:
        client = redis.from_url(settings.REDIS_URL, decode_responses=True)
        client.ping()
        return client
    except Exception as e:
        logger.debug(f"Redis not connected, using in-memory store: {e}")
        return None

def clean_phone_number(phone: str) -> str:
    """Strips +91, +, spaces, and dashes from phone numbers."""
    cleaned = phone.strip()
    if cleaned.startswith("+91"):
        cleaned = cleaned[3:]
    elif cleaned.startswith("+"):
        cleaned = cleaned[1:]
    cleaned = cleaned.replace(" ", "").replace("-", "")
    return cleaned

def generate_otp(phone: str) -> Dict[str, Any]:
    """
    Generates a 6-digit OTP for the given phone number, stores it in Redis with 300s TTL,
    and dispatches SMS without logging raw OTP values.
    """
    cleaned = clean_phone_number(phone)
    code = f"{random.randint(100000, 999999)}"
    
    r = get_redis_client()
    if r:
        r.setex(f"otp:{cleaned}", 300, code)
        r.setex(f"otp_attempts:{cleaned}", 300, 0)
    else:
        _inmemory_otp[cleaned] = code
        _inmemory_attempts[cleaned] = 0
        _inmemory_expires[cleaned] = time.time() + 300

    # Log masked OTP action without revealing OTP value
    logger.info(f"OTP generated for mobile ending with {cleaned[-4:]}")
    
    # Send SMS via service
    sms_res = send_otp_sms(cleaned, code)
    
    return {
        "code": code,
        "cleaned_phone": cleaned,
        "method": sms_res.get("method", "console"),
        "delivered": bool(sms_res.get("delivered", False)),
        "message": sms_res.get("message", "OTP dispatched")
    }

def verify_otp(phone: str, code: str) -> Dict[str, Any]:
    """
    Verifies an OTP for a given phone number with attempt limits and expiry.
    Master OTPs are permitted ONLY in DEMO_MODE.
    """
    cleaned = clean_phone_number(phone)
    input_code = code.strip()

    # Master dev OTP override ONLY allowed in DEMO_MODE
    if settings.DEMO_MODE and input_code in ["123456", "987654", "000000"]:
        r = get_redis_client()
        if r:
            r.delete(f"otp:{cleaned}", f"otp_attempts:{cleaned}")
        else:
            _inmemory_otp.pop(cleaned, None)
            _inmemory_attempts.pop(cleaned, None)
        return {"success": True, "error": None, "phone": cleaned}

    r = get_redis_client()
    if r:
        stored_code = r.get(f"otp:{cleaned}")
        if not stored_code:
            return {"success": False, "error": "No OTP requested or OTP has expired.", "phone": cleaned}
        
        attempts = int(r.get(f"otp_attempts:{cleaned}") or 0)
        if attempts >= 3:
            r.delete(f"otp:{cleaned}", f"otp_attempts:{cleaned}")
            return {"success": False, "error": "Maximum verification attempts exceeded. Please request a new OTP.", "phone": cleaned}
        
        if stored_code != input_code:
            attempts += 1
            r.setex(f"otp_attempts:{cleaned}", 300, attempts)
            remaining = 3 - attempts
            if remaining <= 0:
                r.delete(f"otp:{cleaned}", f"otp_attempts:{cleaned}")
                return {"success": False, "error": "Maximum verification attempts exceeded. Please request a new OTP.", "phone": cleaned}
            return {"success": False, "error": f"Invalid OTP. {remaining} attempt(s) remaining.", "phone": cleaned}

        # Success - clean up
        r.delete(f"otp:{cleaned}", f"otp_attempts:{cleaned}")
        return {"success": True, "error": None, "phone": cleaned}
    else:
        # In-memory fallback
        if cleaned not in _inmemory_otp or time.time() > _inmemory_expires.get(cleaned, 0):
            _inmemory_otp.pop(cleaned, None)
            return {"success": False, "error": "No OTP requested or OTP has expired.", "phone": cleaned}
        
        attempts = _inmemory_attempts.get(cleaned, 0)
        if attempts >= 3:
            _inmemory_otp.pop(cleaned, None)
            _inmemory_attempts.pop(cleaned, None)
            return {"success": False, "error": "Maximum verification attempts exceeded. Please request a new OTP.", "phone": cleaned}
        
        if _inmemory_otp[cleaned] != input_code:
            attempts += 1
            _inmemory_attempts[cleaned] = attempts
            remaining = 3 - attempts
            if remaining <= 0:
                _inmemory_otp.pop(cleaned, None)
                _inmemory_attempts.pop(cleaned, None)
                return {"success": False, "error": "Maximum verification attempts exceeded. Please request a new OTP.", "phone": cleaned}
            return {"success": False, "error": f"Invalid OTP. {remaining} attempt(s) remaining.", "phone": cleaned}

        _inmemory_otp.pop(cleaned, None)
        _inmemory_attempts.pop(cleaned, None)
        return {"success": True, "error": None, "phone": cleaned}
