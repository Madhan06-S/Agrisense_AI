import enum
from datetime import datetime, timezone
from typing import Optional
from sqlalchemy import (
    Column, Integer, String, Boolean, DateTime, ForeignKey, Enum as SAEnum, Text
)
from sqlalchemy.orm import relationship
from app.core.database import Base


class NotificationType(str, enum.Enum):
    evidence_request = "evidence_request"
    claim_approved = "claim_approved"
    claim_rejected = "claim_rejected"
    payout_processed = "payout_processed"
    other = "other"


class Notification(Base):
    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    claim_id = Column(Integer, ForeignKey("claims.id", ondelete="SET NULL"), nullable=True)
    title = Column(String(200), nullable=False)
    message = Column(Text, nullable=False)
    type = Column(SAEnum(NotificationType), nullable=False, default=NotificationType.other)
    is_read = Column(Boolean, default=False, nullable=False)
    action_url = Column(String(500), nullable=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    read_at = Column(DateTime(timezone=True), nullable=True)

    user = relationship("User", back_populates="notifications", foreign_keys=[user_id])
    claim = relationship("Claim", back_populates="notifications", foreign_keys=[claim_id])

    def to_dict(self) -> dict:
        return {
            "id": str(self.id),
            "title": self.title,
            "message": self.message,
            "type": self.type.value if self.type else "other",
            "is_read": self.is_read,
            "action_url": self.action_url,
            "created_at": self.created_at.timestamp() if self.created_at else None,
        }


# Attach back_populates to User (defined in models/user.py) — done once at import.
# We import User here and set the relationship side.
from app.models.user import User as _User  # noqa: E402

_User.notifications = relationship(
    "Notification",
    back_populates="user",
    cascade="all, delete-orphan",
    lazy="select",
    foreign_keys=[Notification.user_id],
)


# Attach back_populates to Claim (defined in models/claim.py).
# Must be done after Claim is fully defined; safe because claim.py is imported first.
try:
    from app.models.claim import Claim as _Claim  # noqa: E402
    _Claim.notifications = relationship(
        "Notification",
        back_populates="claim",
        cascade="all, delete-orphan",
        lazy="select",
        foreign_keys=[Notification.claim_id],
    )
except Exception:
    # Claim may import Notification which imports Claim — break the cycle with a no-op.
    # The notifications relationship on Claim is optional; the Notification→Claim side
    # (foreign key + relationship) is what matters for writes.
    pass
