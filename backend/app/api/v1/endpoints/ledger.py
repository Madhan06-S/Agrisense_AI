import logging
from typing import Dict, Any, List, Optional
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.user import User
from app.models.claim import Claim, ClaimStatus
from app.models.payment import Wallet, WalletTransaction
from app.ledger.chain import (
    append_ledger_entry,
    verify_entire_chain,
    get_claim_ledger_records,
    compute_evidence_hash
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/ledger", tags=["Decision Ledger"])


class PayoutProcessRequest(BaseModel):
    claim_id: int
    payout_option: str = "mobile_wallet"  # "mobile_wallet" or "bank_transfer"
    wallet_provider: Optional[str] = "Airtel Money (Simulated)"  # or "Paytm (Simulated)", "SBI Direct Transfer"
    mobile_number: Optional[str] = "9876543210"
    account_number: Optional[str] = "9876543210123"
    ifsc: Optional[str] = "SBIN0001234"
    amount: Optional[float] = None


@router.get("/verify", response_model=Dict[str, Any])
async def verify_ledger(db: AsyncSession = Depends(get_db)):
    """
    Re-checks the whole hash chain from genesis to tip and reports the first broken link.
    """
    res = await verify_entire_chain(db)
    return res


@router.get("/claim/{claim_id}")
async def get_claim_ledger(claim_id: int, db: AsyncSession = Depends(get_db)):
    """
    Fetch the tamper-evident decision ledger verification trail for a claim.
    """
    records = await get_claim_ledger_records(db, claim_id)
    return [
        {
            "id": r.id,
            "claim_id": r.claim_id,
            "decision": r.decision,
            "evidence_hash": r.evidence_hash,
            "previous_hash": r.previous_hash,
            "timestamp": r.timestamp.isoformat() if r.timestamp else None,
            "hash": r.hash,
            "payload_details": r.payload_details or {}
        }
        for r in records
    ]


@router.get("/records")
async def get_all_records(db: AsyncSession = Depends(get_db)):
    """
    Fetch all records in the tamper-evident decision ledger.
    """
    from app.models.decision_ledger import DecisionLedgerRecord
    stmt = select(DecisionLedgerRecord).order_by(DecisionLedgerRecord.id.asc())
    res = await db.execute(stmt)
    records = res.scalars().all()
    return [
        {
            "id": r.id,
            "claim_id": r.claim_id,
            "decision": r.decision,
            "evidence_hash": r.evidence_hash,
            "previous_hash": r.previous_hash,
            "timestamp": r.timestamp.isoformat() if r.timestamp else None,
            "hash": r.hash,
            "payload_details": r.payload_details or {}
        }
        for r in records
    ]


@router.post("/process-payout")
async def process_payout_ledger_flow(
    payload: PayoutProcessRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """
    Executes multi-step payout flow for RED claims:
    Step 1: approved
    Step 2: disbursement request
    Step 3: wallet credit (or bank credit)
    Step 4: confirmation

    Each step writes an append-only entry to the tamper-evident decision ledger.
    """
    # 1. Fetch claim
    stmt = select(Claim).where(Claim.id == payload.claim_id)
    res = await db.execute(stmt)
    claim = res.scalar_one_or_none()

    if not claim:
        raise HTTPException(status_code=404, detail=f"Claim #{payload.claim_id} not found")

    payout_amount = payload.amount or getattr(claim, "recommended_payout_amount", None) or getattr(claim, "payout_amount", None) or 25000.0

    evidence_hash = await compute_evidence_hash(claim.id, db, {
        "payout_option": payload.payout_option,
        "amount": payout_amount,
        "wallet_provider": payload.wallet_provider
    })

    steps_recorded = []

    # Step 1: Approved
    rec_approved = await append_ledger_entry(
        db=db,
        claim_id=claim.id,
        decision="approved",
        evidence_hash=evidence_hash,
        payload_details={
            "step": 1,
            "status": "APPROVED",
            "amount": payout_amount,
            "message": "Claim damage verified and approved for payout disburser"
        }
    )
    steps_recorded.append({
        "step": 1,
        "name": "approved",
        "hash": rec_approved.hash,
        "record_id": rec_approved.id
    })

    # Step 2: Disbursement Request
    rec_disbursement = await append_ledger_entry(
        db=db,
        claim_id=claim.id,
        decision="disbursement_requested",
        evidence_hash=evidence_hash,
        payload_details={
            "step": 2,
            "status": "DISBURSEMENT_REQUESTED",
            "payout_option": payload.payout_option,
            "provider": payload.wallet_provider or "Simulated Gateway",
            "beneficiary_mobile": payload.mobile_number,
            "amount": payout_amount
        }
    )
    steps_recorded.append({
        "step": 2,
        "name": "disbursement_requested",
        "hash": rec_disbursement.hash,
        "record_id": rec_disbursement.id
    })

    # Step 3: Wallet Credit or Bank Credit
    is_wallet = payload.payout_option == "mobile_wallet"
    step3_decision = "wallet_credited" if is_wallet else "bank_credited"

    # Also credit internal Wallet record if available
    stmt_w = select(Wallet).where(Wallet.farmer_id == claim.farmer_id)
    res_w = await db.execute(stmt_w)
    wallet = res_w.scalar_one_or_none()
    if not wallet:
        wallet = Wallet(farmer_id=claim.farmer_id, balance_inr=0.0)
        db.add(wallet)
        await db.flush()

    wallet.balance_inr += payout_amount
    w_txn = WalletTransaction(
        transaction_id=f"TXN-LEDGER-{claim.id}-{int(datetime.now(timezone.utc).timestamp())}",
        farmer_id=claim.farmer_id,
        amount=payout_amount,
        type="CREDIT",
        description=f"Simulated {payload.payout_option.replace('_', ' ').title()} Payout ({payload.wallet_provider or 'Mobile Wallet'}) for Claim #{claim.id}"
    )
    db.add(w_txn)

    rec_credit = await append_ledger_entry(
        db=db,
        claim_id=claim.id,
        decision=step3_decision,
        evidence_hash=evidence_hash,
        payload_details={
            "step": 3,
            "status": step3_decision.upper(),
            "payout_option": payload.payout_option,
            "provider": payload.wallet_provider,
            "transaction_ref": w_txn.transaction_id,
            "credited_amount": payout_amount
        }
    )
    steps_recorded.append({
        "step": 3,
        "name": step3_decision,
        "hash": rec_credit.hash,
        "record_id": rec_credit.id
    })

    # Step 4: Confirmation
    claim.status = ClaimStatus.payout_processed
    claim.payout_amount = payout_amount
    await db.commit()
    await db.refresh(claim)

    rec_confirm = await append_ledger_entry(
        db=db,
        claim_id=claim.id,
        decision="confirmed",
        evidence_hash=evidence_hash,
        payload_details={
            "step": 4,
            "status": "CONFIRMED",
            "final_claim_status": "payout_processed",
            "payout_amount": payout_amount,
            "confirmation_code": f"CONF-{claim.id}-SUCCESS-2026"
        }
    )
    steps_recorded.append({
        "step": 4,
        "name": "confirmed",
        "hash": rec_confirm.hash,
        "record_id": rec_confirm.id
    })

    return {
        "success": True,
        "claim_id": claim.id,
        "status": claim.status,
        "payout_amount": payout_amount,
        "payout_option": payload.payout_option,
        "wallet_provider": payload.wallet_provider,
        "steps_recorded": steps_recorded,
        "message": f"Multi-step RED claim payout completed: approved -> disbursement request -> {step3_decision} -> confirmed."
    }
