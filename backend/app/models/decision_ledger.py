from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, JSON
from app.core.database import Base


class DecisionLedgerRecord(Base):
    __tablename__ = "decision_ledger_records"

    id = Column(Integer, primary_key=True, index=True)
    claim_id = Column(Integer, ForeignKey("claims.id", ondelete="CASCADE"), nullable=False, index=True)
    decision = Column(String(100), nullable=False)
    evidence_hash = Column(String(64), nullable=False)
    previous_hash = Column(String(64), nullable=False)
    timestamp = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), index=True)
    hash = Column(String(64), nullable=False)
    payload_details = Column(JSON, nullable=True)

    def __repr__(self):
        return f"<DecisionLedgerRecord id={self.id} claim_id={self.claim_id} decision={self.decision} hash={self.hash[:8]}>"
