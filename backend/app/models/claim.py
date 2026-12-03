import enum
from typing import Optional
from datetime import datetime, timezone
from sqlalchemy import (
    Column, Integer, String, Float, Text, DateTime, ForeignKey, Enum as SAEnum, Boolean, JSON
)
from sqlalchemy.orm import relationship
from app.core.database import Base


class ClaimType(str, enum.Enum):
    flood = "flood"
    drought = "drought"
    pest = "pest"
    cyclone = "cyclone"
    hailstorm = "hailstorm"
    fire = "fire"
    other = "other"


class ClaimStatus(str, enum.Enum):
    submitted = "submitted"
    under_review = "under_review"
    approved = "approved"
    approved_pending_sanction = "approved_pending_sanction"
    rejected = "rejected"
    closed_no_damage = "closed_no_damage"
    field_visit_required = "field_visit_required"
    pending_evidence = "pending_evidence"
    payout_processed = "payout_processed"


class Claim(Base):
    __tablename__ = "claims"

    id = Column(Integer, primary_key=True, index=True)
    farm_id = Column(Integer, ForeignKey("farms.id", ondelete="CASCADE"), nullable=False)
    farmer_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)

    claim_type = Column(SAEnum(ClaimType), nullable=False)
    description = Column(Text, nullable=True)
    status = Column(SAEnum(ClaimStatus), nullable=False, default=ClaimStatus.submitted, index=True)

    analysis_status = Column(String(20), default="pending", nullable=True)  # pending | completed | failed
    analysis_error_reason = Column(Text, nullable=True)
    recommended_payout_amount = Column(Float, nullable=True)

    ai_damage_score = Column(Float, nullable=True)  # 0-100
    ai_decision = Column(String(10), nullable=True)  # green | yellow | red
    ai_evidence = Column(JSON, nullable=True)  # Multi-signal evidence dictionary
    officer_remarks = Column(Text, nullable=True)
    reviewed_by = Column(Integer, ForeignKey("users.id"), nullable=True)

    # Payout fields
    payout_amount = Column(Float, nullable=True)
    damage_percent = Column(Float, nullable=True)
    farm_area = Column(Float, nullable=True)
    sum_insured = Column(Float, nullable=True)


    # PFMS & Parametric Trigger fields
    pfms_transaction_id = Column(String(100), nullable=True)
    scheme_code = Column(String(100), nullable=True)
    sanction_order_no = Column(String(100), nullable=True)
    is_parametric = Column(Boolean, default=False)
    trigger_source = Column(String(50), nullable=True)
    imd_alert_id = Column(Integer, nullable=True)

    # Policy & Snapshot Binding
    policy_id = Column(Integer, ForeignKey("insurance_policies.id", ondelete="SET NULL"), nullable=True)
    insured_snapshot_id = Column(String(100), nullable=True)
    insured_boundary_version = Column(Integer, default=1, nullable=True)
    coverage_type = Column(String(100), nullable=True)  # Standing Crop / Yield Loss, Prevented Sowing, etc.
    damage_type = Column(String(100), nullable=True)  # Flood, Drought, Cyclone, Hailstorm, Heavy Rain, Pest/Disease, Other

    # Timestamps
    submitted_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=True)
    created_at = Column(DateTime, default=lambda: datetime.now(timezone.utc), nullable=True)
    reviewed_at = Column(DateTime, nullable=True)
    resolved_at = Column(DateTime, nullable=True)

    # Auto-action records (Traffic Light pillar).  These are denormalised
    # integer links (no FK) because the relationship is owned by the child table
    # which holds the FK to claims.id — keeping an FK here too would create
    # multiple FK paths between the two tables.
    payout_record_id = Column(Integer, nullable=True)
    field_agent_dispatch_id = Column(Integer, nullable=True)

    # Relationships
    farm = relationship("Farm", back_populates="claims")
    policy = relationship("InsurancePolicy", back_populates="claims")
    farmer = relationship("User", back_populates="claims", foreign_keys=[farmer_id])
    images = relationship("ClaimImage", back_populates="claim", lazy="select", cascade="all, delete-orphan")
    damage_assessment = relationship("DamageAssessment", back_populates="claim", uselist=False, lazy="select")
    fraud_flags = relationship("FraudFlag", back_populates="claim", lazy="select")
    audit_blocks = relationship("AuditBlock", back_populates="claim", lazy="select", cascade="all, delete-orphan")

    @property
    def farmer_name(self) -> Optional[str]:
        if "farmer" in self.__dict__ and self.farmer:
            return getattr(self.farmer, "full_name", None) or getattr(self.farmer, "name", None) or getattr(self.farmer, "email", None)
        return None

    @property
    def farm_name(self) -> Optional[str]:
        if "farm" in self.__dict__ and self.farm:
            return getattr(self.farm, "name", None)
        return None

    def __repr__(self):
        return f"<Claim id={self.id} status={self.status} score={self.ai_damage_score}>"


class PayoutRecord(Base):
    """Visible payout record created when a RED claim triggers an instant
    micro-payout.  This is the demo representation of the digital-wallet / DBT
    rail called for in the Pillar 5 problem statement — the wallet integration
    itself is a later phase; this record makes the payout visible in the UI and
    audit trail."""
    __tablename__ = "payout_records"

    id = Column(Integer, primary_key=True, index=True)
    claim_id = Column(Integer, ForeignKey("claims.id", ondelete="CASCADE"), nullable=False, index=True)
    transaction_id = Column(String(100), nullable=False, unique=True)
    amount_inr = Column(Float, nullable=False)
    status = Column(String(30), nullable=False, default="dispatched")  # dispatched | credited | failed
    trigger_source = Column(String(50), nullable=False, default="traffic_light_red")
    dispatched_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    credited_at = Column(DateTime(timezone=True), nullable=True)
    failure_reason = Column(Text, nullable=True)

    claim = relationship("Claim", foreign_keys=[claim_id])


class FieldAgentDispatch(Base):
    """Record created when a YELLOW claim is routed to a cooperative field agent
    at the farm's GPS coordinates, per the Pillar 5 Yellow-zone workflow."""
    __tablename__ = "field_agent_dispatch"

    id = Column(Integer, primary_key=True, index=True)
    claim_id = Column(Integer, ForeignKey("claims.id", ondelete="CASCADE"), nullable=False, index=True)
    agent_name = Column(String(200), nullable=False)
    agent_phone = Column(String(20), nullable=True)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    status = Column(String(30), nullable=False, default="dispatched")  # dispatched | arrived | completed | cancelled
    dispatched_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), nullable=False)
    arrived_at = Column(DateTime(timezone=True), nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    notes = Column(Text, nullable=True)

    claim = relationship("Claim", foreign_keys=[claim_id])
