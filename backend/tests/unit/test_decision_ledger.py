import pytest
from sqlalchemy.ext.asyncio import AsyncSession
from app.ledger.chain import append_ledger_entry, verify_entire_chain, get_claim_ledger_records
from app.models.decision_ledger import DecisionLedgerRecord
from app.models.claim import Claim, ClaimStatus, ClaimType
from datetime import datetime, timezone


@pytest.mark.asyncio
async def test_decision_ledger_append_and_verify(db_session: AsyncSession):
    # 1. Create a dummy claim
    claim = Claim(
        farm_id=1,
        farmer_id=1,
        claim_type=ClaimType.drought,
        description="Test drought claim for decision ledger",
        status=ClaimStatus.submitted,
        submitted_at=datetime.now(timezone.utc)
    )
    db_session.add(claim)
    await db_session.commit()
    await db_session.refresh(claim)

    # 2. Append records to decision ledger
    r1 = await append_ledger_entry(
        db=db_session,
        claim_id=claim.id,
        decision="submitted",
        evidence_hash="1111111111111111111111111111111111111111111111111111111111111111",
        payload_details={"action": "SUBMIT"}
    )
    assert r1.id is not None
    assert r1.previous_hash == "0000000000000000000000000000000000000000000000000000000000000000"

    r2 = await append_ledger_entry(
        db=db_session,
        claim_id=claim.id,
        decision="approved",
        evidence_hash="2222222222222222222222222222222222222222222222222222222222222222",
        payload_details={"action": "APPROVE"}
    )
    assert r2.previous_hash == r1.hash

    # 3. Verify chain
    verification = await verify_entire_chain(db_session)
    assert verification["valid"] is True
    assert verification["first_broken_link"] is None
    assert verification["total_records"] >= 2

    # 4. Query claim ledger
    records = await get_claim_ledger_records(db_session, claim.id)
    assert len(records) == 2
    assert records[0].decision == "submitted"
    assert records[1].decision == "approved"


@pytest.mark.asyncio
async def test_decision_ledger_tamper_detection(db_session: AsyncSession):
    # Create claim and add record
    claim = Claim(
        farm_id=1,
        farmer_id=1,
        claim_type=ClaimType.flood,
        description="Test flood claim",
        status=ClaimStatus.submitted,
        submitted_at=datetime.now(timezone.utc)
    )
    db_session.add(claim)
    await db_session.commit()
    await db_session.refresh(claim)

    r1 = await append_ledger_entry(db=db_session, claim_id=claim.id, decision="submitted")
    r2 = await append_ledger_entry(db=db_session, claim_id=claim.id, decision="approved")

    # Tamper with r2 hash directly in database
    r2.hash = "0000000000000000000000000000000000000000000000000000000000000000"
    await db_session.commit()

    # Re-verify chain
    verification = await verify_entire_chain(db_session)
    assert verification["valid"] is False
    assert verification["first_broken_link"] == r2.id


@pytest.mark.asyncio
async def test_red_claim_multi_step_payout_ledger_records(db_session: AsyncSession):
    # Test 4-step RED claim payout flow: approved -> disbursement_requested -> wallet_credited -> confirmed
    claim = Claim(
        farm_id=1,
        farmer_id=1,
        claim_type=ClaimType.pest,
        description="Severe RED claim test",
        status=ClaimStatus.submitted,
        submitted_at=datetime.now(timezone.utc)
    )
    db_session.add(claim)
    await db_session.commit()
    await db_session.refresh(claim)

    steps = ["approved", "disbursement_requested", "wallet_credited", "confirmed"]
    prev_hash = None
    for step in steps:
        rec = await append_ledger_entry(
            db=db_session,
            claim_id=claim.id,
            decision=step,
            payload_details={"payout_option": "mobile_wallet", "provider": "Airtel Money (Simulated)"}
        )
        if prev_hash:
            assert rec.previous_hash == prev_hash
        prev_hash = rec.hash

    claim_records = await get_claim_ledger_records(db_session, claim.id)
    assert len(claim_records) == 4
    decisions = [r.decision for r in claim_records]
    assert decisions == steps

    verification = await verify_entire_chain(db_session)
    assert verification["valid"] is True
