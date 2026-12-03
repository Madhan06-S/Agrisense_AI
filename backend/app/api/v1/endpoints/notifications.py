import logging
from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import decode_token as decode_jwt
from app.models.notification import Notification, NotificationType

logger = logging.getLogger(__name__)
router = APIRouter()


def get_user_id_from_req(request: Request) -> int:
    token = request.cookies.get("access_token")
    if not token:
        auth_header = request.headers.get("Authorization")
        if auth_header and auth_header.startswith("Bearer "):
            token = auth_header.split(" ")[1]
    if not token:
        return 1
    try:
        payload = decode_jwt(token)
        return int(payload.get("sub", 1))
    except Exception:
        return 1


def _notif_query(user_id: int):
    return select(Notification).where(Notification.user_id == user_id).order_by(Notification.created_at.desc())


async def create_notification(
    db: AsyncSession,
    user_id: int,
    title: str,
    message: str,
    notif_type: NotificationType,
    action_url: str = "/dashboard/farmer",
    claim_id: Optional[int] = None,
) -> Notification:
    """Write a notification to the DB for `user_id`. SMS is dispatched as a
    one-way leg (failures logged, not raised)."""
    notif = Notification(
        user_id=user_id,
        title=title,
        message=message,
        type=notif_type,
        action_url=action_url,
        claim_id=claim_id,
        is_read=False,
    )
    db.add(notif)
    await db.flush()
    await db.refresh(notif)
    await db.commit()
    logger.info("Notification created for user %s: %s — %s", user_id, title, message[:60])

    # SMS dispatch (one-way; failures logged). SMS is sent after the DB commit
    # so that a failed SMS does not roll back the notification.
    await _send_sms_for_notification(db, notif)
    return notif


async def _send_sms_for_notification(db: AsyncSession, notif: Notification) -> None:
    """Send the SMS for a notification if the farmer has a phone registered."""
    if notif.claim_id in (None, 0):
        return
    claim_ref = f"CLM-{notif.claim_id}"

    # Load the farmer's phone from the DB.
    phone: Optional[str] = None
    try:
        from app.models.user import User
        user_res = await db.execute(select(User).where(User.id == notif.user_id))
        user = user_res.scalar_one_or_none()
        if user:
            phone = getattr(user, "phone", None) or None
    except Exception as load_err:
        logger.warning("Could not load user %s for SMS: %s", notif.user_id, load_err)

    if not phone:
        logger.warning("No phone for SMS notification on claim %s", claim_ref)
        return

    # Payout notifications need the actual amount; load it from the DB so we do
    # not depend on the caller having refreshed the claim object first.
    payout_amount: float | None = None
    if notif.type == NotificationType.payout_processed and notif.claim_id:
        try:
            from app.models.claim import Claim
            claim_res = await db.execute(
                select(Claim.payout_amount).where(Claim.id == notif.claim_id)
            )
            payout_amount = claim_res.scalar() or None
        except Exception as load_err:
            logger.warning("Could not load payout amount for claim %s: %s", claim_ref, load_err)

    if notif.type == NotificationType.evidence_request:
        text = (
            f"AgriSense: Your officer asked for fresh photos of your field. "
            f"Please send 2 photos from your phone for {claim_ref}."
        )
    elif notif.type == NotificationType.claim_approved:
        text = (
            f"AgriSense: Your claim {claim_ref} was approved by your officer. "
            f"Check your bank account for the money."
        )
    elif notif.type == NotificationType.claim_rejected:
        text = (
            f"AgriSense: Your claim {claim_ref} was not approved by your officer. "
            f"You can appeal by contacting your agriculture officer."
        )
    elif notif.type == NotificationType.payout_processed:
        amount = payout_amount if payout_amount is not None else 0
        text = (
            f"AgriSense: Your officer processed payment of ₹{amount:,.0f} for {claim_ref}. "
            f"Check your bank account. Contact your officer if money does not arrive."
        )
    elif notif.type == NotificationType.claim_auto_closed:
        text = (
            f"AgriSense: Your claim {claim_ref} was auto-closed by satellite analysis. "
            f"No damage was detected — no payout is due. Open the app for details."
        )
    elif notif.type == NotificationType.field_agent_dispatch:
        text = (
            f"AgriSense: A field agent is being sent to your farm for claim {claim_ref}. "
            f"Please be available for the visit. Open the app for GPS details."
        )
    else:
        text = f"AgriSense: Update on your claim {claim_ref}. Open the app to read."

    try:
        from app.copilot.delivery import dispatch_sms_alert

        if dispatch_sms_alert(phone, text):
            logger.info("SMS notification delivered to %s for %s (%s)", phone, claim_ref, notif.type.value)
        else:
            logger.warning(
                "SMS notification not delivered to %s for %s (%s) — skipping",
                phone,
                claim_ref,
                notif.type.value,
            )
    except Exception as sms_err:
        logger.warning("SMS dispatch error for %s: %s", phone, sms_err)


@router.get("/")
async def get_notifications(request: Request, db: AsyncSession = Depends(get_db)) -> list:
    user_id = get_user_id_from_req(request)
    result = await db.execute(_notif_query(user_id))
    return [n.to_dict() for n in result.scalars().all()]


@router.get("/unread-count")
async def get_unread_count(request: Request, db: AsyncSession = Depends(get_db)) -> dict:
    user_id = get_user_id_from_req(request)
    from sqlalchemy import func
    result = await db.execute(
        select(func.count(Notification.id)).where(
            Notification.user_id == user_id, Notification.is_read == False
        )
    )
    return {"unread_count": result.scalar()}


@router.post("/{id}/read")
async def mark_read(request: Request, id: str, db: AsyncSession = Depends(get_db)) -> dict:
    user_id = get_user_id_from_req(request)
    result = await db.execute(
        select(Notification).where(
            Notification.id == int(id), Notification.user_id == user_id
        )
    )
    notif = result.scalar_one_or_none()
    if not notif:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found")
    notif.is_read = True
    notif.read_at = datetime.now(timezone.utc)
    await db.commit()
    return {"message": "Notification marked as read"}


@router.post("/read-all")
async def mark_all_read(request: Request, db: AsyncSession = Depends(get_db)) -> dict:
    user_id = get_user_id_from_req(request)
    await db.execute(
        update(Notification)
        .where(Notification.user_id == user_id, Notification.is_read == False)
        .values(is_read=True, read_at=datetime.now(timezone.utc))
    )
    await db.commit()
    return {"message": "All notifications marked as read"}


# Demo hook: writes to DB now instead of an in-memory store.
@router.post("/trigger-demo-notif")
async def trigger_demo_notif(
    title: str,
    message: str,
    type: str,
    request: Request,
    db: AsyncSession = Depends(get_db),
):
    user_id = get_user_id_from_req(request)
    try:
        notif_type = NotificationType(type)
    except Exception:
        notif_type = NotificationType.other
    notif = await create_notification(
        db=db,
        user_id=user_id,
        title=title,
        message=message,
        notif_type=notif_type,
        action_url="/dashboard/farmer",
    )
    return {"message": "Demo notification triggered", "notification": notif.to_dict()}
