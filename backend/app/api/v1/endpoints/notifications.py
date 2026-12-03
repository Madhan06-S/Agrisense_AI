import logging
import time
from typing import List, Dict, Any, Optional, Union
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel
from app.core.security import decode_token as decode_jwt

logger = logging.getLogger(__name__)
router = APIRouter()

# In-memory notifications database (user_id -> list of notifications)
# Structure: id, user_id, title, message, type, is_read, created_at, action_url
USER_NOTIFICATIONS: Dict[str, List[Dict[str, Any]]] = {}

# SMS dispatch hook (wired to app.copilot.delivery; replace with a real SMS
# provider such as Twilio / Fast2SMS when credentials are configured).
def _dispatch_sms(phone: str, text: str) -> bool:
    try:
        from app.copilot.delivery import dispatch_sms_alert
        return dispatch_sms_alert(phone, text)
    except Exception as sms_err:
        logger.warning("SMS dispatch failed for %s: %s", phone, sms_err)
        return False


def create_notification(
    user_id: Union[int, str],
    title: str,
    message: str,
    notif_type: str,
    action_url: str = "/dashboard/farmer",
) -> Dict[str, Any]:
    """Push a notification into the in-memory store for `user_id`."""
    key = str(user_id)
    seed_notifications_for_user(key)
    new_notif: Dict[str, Any] = {
        "id": f"notif-{int(time.time())}-{len(USER_NOTIFICATIONS[key])}",
        "title": title,
        "message": message,
        "type": notif_type,
        "is_read": False,
        "created_at": time.time(),
        "action_url": action_url,
    }
    USER_NOTIFICATIONS[key].insert(0, new_notif)
    logger.info("Notification created for user %s: %s — %s", key, title, message[:60])
    return new_notif


def send_farmer_sms(
    phone: str,
    claim_id: int,
    notif_type: str,
    officer_name: Union[str, None] = None,
) -> None:
    """Send a plain-language SMS to the farmer's registered phone."""
    claim_ref = f"CLM-{claim_id}"
    if not phone:
        logger.warning("No phone for SMS notification on claim %s", claim_ref)
        return
    display_name = officer_name or None
    if notif_type == "evidence_request":
        text = (
            f"AgriSense: Your officer asked for fresh photos of your field. "
            f"Please send 2 photos from your phone for {claim_ref}."
        )
    elif notif_type == "claim_approved":
        text = (
            f"AgriSense: Your claim {claim_ref} was approved by your officer. "
            f"Money will be sent to your bank account. Contact your officer for details."
        )
    elif notif_type == "claim_rejected":
        text = (
            f"AgriSense: Your claim {claim_ref} was not approved by your officer. "
            f"You can appeal by contacting your agriculture officer."
        )
    elif notif_type == "payout_processed":
        text = (
            f"AgriSense: Payment for claim {claim_ref} was processed by your officer. "
            f"Check your bank account. Contact your officer if money does not arrive."
        )
    else:
        text = f"AgriSense: Update on your claim {claim_ref}. Open the app to read."
    _dispatch_sms(phone, text)
    logger.info("SMS notification sent to %s for %s (%s)", phone, claim_ref, notif_type)


async def send_farmer_notification(
    db: Any,
    claim: Any,
    notif_type: str,
    title: str,
    message: str,
    officer_name: Union[str, None] = None,
) -> None:
    """Create a web notification for the claim's farmer and send an SMS.

    This is the single hook the officer actions call so the farmer is notified
    on the dashboard bell and on their registered phone number.
    """
    farmer_id = getattr(claim, "farmer_id", None)
    if farmer_id is None:
        logger.warning("Claim %s has no farmer_id; notification skipped", getattr(claim, "id", "?"))
        return

    # Farmer's registered phone for the SMS leg.
    farmer_phone: Union[str, None] = None
    try:
        from app.models.user import User
        from sqlalchemy import select
        farmer_res = await db.execute(select(User).where(User.id == farmer_id))
        farmer = farmer_res.scalar_one_or_none()
        if farmer:
            farmer_phone = getattr(farmer, "phone", None) or None
    except Exception as farmer_err:
        logger.warning("Could not load farmer %s for SMS: %s", farmer_id, farmer_err)

    create_notification(
        user_id=farmer_id,
        title=title,
        message=message,
        notif_type=notif_type,
        action_url=f"/dashboard/farmer/claims/decision?claim_id={getattr(claim, 'id', 0)}",
    )
    send_farmer_sms(
        phone=farmer_phone,
        claim_id=getattr(claim, "id", 0),
        notif_type=notif_type,
        officer_name=officer_name,
    )


def get_user_id_from_req(request: Request) -> str:
    token = request.cookies.get("access_token")
    if not token:
        auth_header = request.headers.get("Authorization")
        if auth_header and auth_header.startswith("Bearer "):
            token = auth_header.split(" ")[1]
    if not token:
        # Fallback to a default user ID for demo purposes if not logged in
        return "1"
    try:
        payload = decode_jwt(token)
        return str(payload.get("sub"))
    except Exception:
        return "1"

def seed_notifications_for_user(user_id: str):
    if user_id not in USER_NOTIFICATIONS:
        USER_NOTIFICATIONS[user_id] = []

@router.get("/")
async def get_notifications(request: Request):
    user_id = get_user_id_from_req(request)
    seed_notifications_for_user(user_id)
    return USER_NOTIFICATIONS[user_id]

@router.get("/unread-count")
async def get_unread_count(request: Request):
    user_id = get_user_id_from_req(request)
    seed_notifications_for_user(user_id)
    unread_count = sum(1 for n in USER_NOTIFICATIONS[user_id] if not n["is_read"])
    return {"unread_count": unread_count}

@router.post("/{id}/read")
async def mark_read(id: str, request: Request):
    user_id = get_user_id_from_req(request)
    seed_notifications_for_user(user_id)
    for n in USER_NOTIFICATIONS[user_id]:
        if n["id"] == id:
            n["is_read"] = True
            return {"message": "Notification marked as read"}
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")

@router.post("/read-all")
async def mark_all_read(request: Request):
    user_id = get_user_id_from_req(request)
    seed_notifications_for_user(user_id)
    for n in USER_NOTIFICATIONS[user_id]:
        n["is_read"] = True
    return {"message": "All notifications marked as read"}

# Add helper endpoint to trigger a demo notification
@router.post("/trigger-demo-notif")
async def trigger_demo_notif(title: str, message: str, type: str, request: Request):
    user_id = get_user_id_from_req(request)
    seed_notifications_for_user(user_id)
    new_notif = {
        "id": f"notif-demo-{int(time.time())}",
        "title": title,
        "message": message,
        "type": type,
        "is_read": False,
        "created_at": time.time(),
        "action_url": "/dashboard/farmer"
    }
    USER_NOTIFICATIONS[user_id].insert(0, new_notif)
    return {"message": "Demo notification triggered", "notification": new_notif}
