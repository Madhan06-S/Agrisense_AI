import json
import hashlib
import logging
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.models.decision_ledger import DecisionLedgerRecord
from app.models.claim import Claim
from app.models.damage_assessment import DamageAssessment

logger = logging.getLogger(__name__)

GENESIS_PREVIOUS_HASH = "0000000000000000000000000000000000000000000000000000000000000000"


def compute_sha256(data: str) -> str:
    return hashlib.sha256(data.encode("utf-8")).hexdigest()


def format_ts_for_ledger(dt: Optional[datetime]) -> str:
    """Consistently formats datetime to UTC ISO-8601 string for signature matching."""
    if dt is None:
        dt = datetime.now(timezone.utc)
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.strftime("%Y-%m-%dT%H:%M:%S.%fZ")


async def compute_evidence_hash(claim_id: int, db: AsyncSession, custom_data: Optional[Dict[str, Any]] = None) -> str:
    """
    Computes a deterministic SHA-256 evidence hash for a claim.
    Fuses claim details, satellite NDVI, SAR flood, rain, and photo hashes.
    """
    evidence_payload = {
        "claim_id": claim_id,
        "custom_data": custom_data or {},
    }

    try:
        stmt = select(Claim).where(Claim.id == claim_id)
        res = await db.execute(stmt)
        claim = res.scalar_one_or_none()
        if claim:
            evidence_payload["farm_id"] = claim.farm_id
            evidence_payload["claim_type"] = str(claim.claim_type)
            evidence_payload["ai_damage_score"] = claim.ai_damage_score
            evidence_payload["ai_decision"] = claim.ai_decision

            stmt_da = select(DamageAssessment).where(DamageAssessment.claim_id == claim_id)
            res_da = await db.execute(stmt_da)
            da = res_da.scalar_one_or_none()
            if da and da.explanation_json:
                evidence_payload["ndvi_mean"] = da.explanation_json.get("ndvi_mean")
                evidence_payload["gee_status"] = da.explanation_json.get("gee_status")
                evidence_payload["weather"] = da.explanation_json.get("weather")
    except Exception as e:
        logger.warning(f"Could not load claim evidence context for claim {claim_id}: {e}")

    serialized = json.dumps(evidence_payload, sort_keys=True, default=str)
    return compute_sha256(serialized)


async def append_ledger_entry(
    db: AsyncSession,
    claim_id: int,
    decision: str,
    evidence_hash: Optional[str] = None,
    payload_details: Optional[Dict[str, Any]] = None,
    timestamp: Optional[datetime] = None
) -> DecisionLedgerRecord:
    """
    Appends a new hash-chained decision or payout record to the decision ledger.
    """
    # 1. Fetch latest record across the entire ledger to get previous_hash
    stmt = select(DecisionLedgerRecord).order_by(DecisionLedgerRecord.id.desc()).limit(1)
    res = await db.execute(stmt)
    last_record = res.scalar_one_or_none()

    previous_hash = last_record.hash if last_record else GENESIS_PREVIOUS_HASH

    # 2. Compute evidence hash if not provided
    if not evidence_hash:
        evidence_hash = await compute_evidence_hash(claim_id, db, payload_details)

    # 3. Create formatted timestamp string
    ts = timestamp or datetime.now(timezone.utc)
    ts_str = format_ts_for_ledger(ts)

    # 4. Calculate entry hash (SHA-256 of claim_id|decision|evidence_hash|previous_hash|timestamp_iso)
    raw_payload = f"{claim_id}|{decision}|{evidence_hash}|{previous_hash}|{ts_str}"
    entry_hash = compute_sha256(raw_payload)

    # 5. Persist record
    record = DecisionLedgerRecord(
        claim_id=claim_id,
        decision=decision,
        evidence_hash=evidence_hash,
        previous_hash=previous_hash,
        timestamp=ts,
        hash=entry_hash,
        payload_details=payload_details or {}
    )

    db.add(record)
    await db.commit()
    await db.refresh(record)

    logger.info(f"Append-only decision ledger block #{record.id} written for claim #{claim_id}: decision={decision}, hash={record.hash[:12]}")
    return record


async def verify_entire_chain(db: AsyncSession) -> Dict[str, Any]:
    """
    Re-checks the whole hash chain from genesis to tip and reports the first broken link.
    """
    stmt = select(DecisionLedgerRecord).order_by(DecisionLedgerRecord.id.asc())
    res = await db.execute(stmt)
    records = res.scalars().all()

    if not records:
        return {
            "valid": True,
            "total_records": 0,
            "first_broken_link": None,
            "message": "Ledger is empty. Zero records verified.",
            "verified_at": datetime.now(timezone.utc).isoformat()
        }

    expected_prev_hash = GENESIS_PREVIOUS_HASH

    for idx, rec in enumerate(records):
        # 1. Verify previous_hash link
        if rec.previous_hash != expected_prev_hash:
            return {
                "valid": False,
                "total_records": len(records),
                "first_broken_link": rec.id,
                "reason": f"Broken link at record #{rec.id}: expected previous_hash '{expected_prev_hash[:12]}...', got '{rec.previous_hash[:12]}...'",
                "verified_at": datetime.now(timezone.utc).isoformat()
            }

        # 2. Recalculate entry SHA-256 hash
        ts_str = format_ts_for_ledger(rec.timestamp)
        raw_payload = f"{rec.claim_id}|{rec.decision}|{rec.evidence_hash}|{rec.previous_hash}|{ts_str}"
        recomputed_hash = compute_sha256(raw_payload)

        if rec.hash != recomputed_hash:
            return {
                "valid": False,
                "total_records": len(records),
                "first_broken_link": rec.id,
                "reason": f"Tampered hash signature at record #{rec.id}: recorded hash '{rec.hash[:12]}...' != recalculated hash '{recomputed_hash[:12]}...'",
                "verified_at": datetime.now(timezone.utc).isoformat()
            }

        expected_prev_hash = rec.hash

    return {
        "valid": True,
        "total_records": len(records),
        "first_broken_link": None,
        "message": f"Tamper-evident chain fully intact across all {len(records)} records.",
        "verified_at": datetime.now(timezone.utc).isoformat()
    }


async def get_claim_ledger_records(db: AsyncSession, claim_id: int) -> List[DecisionLedgerRecord]:
    """
    Returns all verification trail records for a specific claim ordered by id ASC.
    """
    stmt = (
        select(DecisionLedgerRecord)
        .where(DecisionLedgerRecord.claim_id == claim_id)
        .order_by(DecisionLedgerRecord.id.asc())
    )
    res = await db.execute(stmt)
    return res.scalars().all()
