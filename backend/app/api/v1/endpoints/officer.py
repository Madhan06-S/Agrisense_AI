from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, BackgroundTasks
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_, or_
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.core.security import require_officer, get_current_user
from app.core.otp_service import clean_phone_number
from app.models.claim import Claim, ClaimStatus, ClaimType
from app.models.farm import Farm
from app.models.user import User, UserRole
from app.models.fraud_flag import FraudFlag
from app.models.damage_assessment import DamageAssessment
from app.schemas.claim import ClaimOut, ClaimDetailOut, OfficerDecision
from app.compliance.audit_chain import AuditChainEngine
from app.payments.pfms import PFMSEngine
from typing import Literal
from pydantic import BaseModel, Field, ValidationInfo, field_validator

router = APIRouter(prefix="/officer", tags=["Officer"])


@router.get("/claims", response_model=List[ClaimDetailOut])
async def list_all_claims(
    status: Optional[str] = Query(None),
    claim_type: Optional[str] = Query(None),
    district: Optional[str] = Query(None),
    min_score: Optional[float] = Query(None),
    max_score: Optional[float] = Query(None),
    search: Optional[str] = Query(None),
    skip: int = Query(0, ge=0),
    limit: int = Query(20, le=100),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_officer),
):
    query = (
        select(Claim)
        .options(
            selectinload(Claim.images),
            selectinload(Claim.damage_assessment),
            selectinload(Claim.fraud_flags),
            selectinload(Claim.farmer),
            selectinload(Claim.farm),
        )
        .order_by(Claim.id.desc())
    )

    filters = []
    if status:
        filters.append(Claim.status == status)
    if claim_type:
        filters.append(Claim.claim_type == claim_type)
    if min_score is not None:
        filters.append(Claim.ai_damage_score >= min_score)
    if max_score is not None:
        filters.append(Claim.ai_damage_score <= max_score)
    
    if district:
        query = query.outerjoin(Claim.farm).outerjoin(Claim.farmer, Claim.farmer_id == User.id)
        filters.append(or_(Farm.district.ilike(f"%{district}%"), User.district.ilike(f"%{district}%")))

    if search:
        if not district:
            query = query.outerjoin(Claim.farm).outerjoin(Claim.farmer, Claim.farmer_id == User.id)
        search_pattern = f"%{search}%"
        filters.append(or_(
            User.full_name.ilike(search_pattern),
            User.email.ilike(search_pattern),
            Farm.name.ilike(search_pattern),
            Claim.description.ilike(search_pattern),
            Claim.claim_type.ilike(search_pattern)
        ))

    if filters:
        query = query.where(and_(*filters))

    result = await db.execute(query.offset(skip).limit(limit))
    return result.scalars().all()


@router.get("/claims/{claim_id}", response_model=ClaimDetailOut)
async def get_claim_detail(
    claim_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_officer),
):
    result = await db.execute(
        select(Claim)
        .options(
            selectinload(Claim.images),
            selectinload(Claim.damage_assessment),
            selectinload(Claim.fraud_flags),
            selectinload(Claim.farmer),
            selectinload(Claim.farm),
        )
        .where(Claim.id == claim_id)
    )
    claim = result.scalar_one_or_none()
    if not claim:
        raise HTTPException(status_code=404, detail="Claim not found")
    return claim


class OfficerDecisionRequest(BaseModel):
    action: Literal["approve", "reject"]
    remarks: str

@router.post("/claims/{claim_id}/decision")
async def officer_decision(
    claim_id: int,
    req: OfficerDecisionRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # Security: only officers/admins
    if current_user.role not in ["officer", "admin"]:
        raise HTTPException(403, "Only officers can approve or reject claims")
    
    result = await db.execute(select(Claim).where(Claim.id == claim_id))
    claim = result.scalar_one_or_none()
    if not claim:
        raise HTTPException(404, "Claim not found")
    
    # Block changing already-decided claims
    if claim.status in [ClaimStatus.approved, ClaimStatus.rejected]:
        raise HTTPException(400, f"Claim already {claim.status}")
    
    if req.action == "approve":
        claim.status = ClaimStatus.approved
        action_type = "APPROVED"
    else:
        claim.status = ClaimStatus.rejected
        action_type = "REJECTED"
    
    claim.officer_remarks = req.remarks
    claim.reviewed_at = datetime.utcnow()
    
    if hasattr(claim, "reviewed_by"):
        claim.reviewed_by = current_user.id
    if hasattr(claim, "officer_id"):
        claim.officer_id = current_user.id
    
    # CRITICAL: Commit and refresh
    await db.commit()
    await db.refresh(claim)
    
    # Log to audit chain
    await AuditChainEngine.add_block(
        claim_id=claim_id,
        action=action_type,
        actor_id=current_user.id,
        actor_role="Officer",
        actor_name=current_user.full_name,
        db=db,
    )
    try:
        from app.ledger.chain import append_ledger_entry
        await append_ledger_entry(
            db=db,
            claim_id=claim_id,
            decision=action_type.lower(),
            payload_details={"officer_id": current_user.id, "remarks": req.remarks}
        )
    except Exception as le_err:
        print(f"Ledger note: {le_err}")
    
    # If approved, generate PFMS sanction order
    if req.action == "approve":
        try:
            # Fetch farmer details
            farmer_stmt = select(User).where(User.id == claim.farmer_id)
            farmer_res = await db.execute(farmer_stmt)
            farmer = farmer_res.scalar_one()

            sanction_amount = getattr(claim, "recommended_payout_amount", None) or getattr(claim, "payout_amount", None) or getattr(claim, "sum_insured", None) or 50000.00

            await PFMSEngine.create_sanction(
                claim=claim,
                beneficiary_name=farmer.full_name,
                amount=sanction_amount,
                db=db,
            )

            # Log PFMS creation to audit chain
            await AuditChainEngine.add_block(
                claim_id=claim_id,
                action="SANCTION_CREATED",
                actor_id=current_user.id,
                actor_role="Officer",
                actor_name=current_user.full_name,
                db=db,
            )
        except Exception:
            pass
            
    return {
        "status": "success",
        "claim_id": claim_id,
        "new_status": claim.status,
        "officer_remarks": claim.officer_remarks
    }


@router.post("/claims/{claim_id}/payout")
async def mark_payout_processed(
    claim_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    if current_user.role not in ["officer", "admin"]:
        raise HTTPException(status_code=403, detail="Only officers can process payouts")
    
    result = await db.execute(select(Claim).where(Claim.id == claim_id))
    claim = result.scalar_one_or_none()
    if not claim:
        raise HTTPException(status_code=404, detail="Claim not found")
    
    valid_statuses = [ClaimStatus.approved, ClaimStatus.approved_pending_sanction, "approved", "approved_pending_sanction"]
    if claim.status not in valid_statuses:
        raise HTTPException(status_code=400, detail="Claim must be approved before processing payout")
    
    payout_amt = getattr(claim, "recommended_payout_amount", None) or getattr(claim, "payout_amount", None) or getattr(claim, "sum_insured", None) or 50000.0
    claim.payout_amount = payout_amt
    claim.status = ClaimStatus.payout_processed
    await db.commit()
    await db.refresh(claim)
    
    await AuditChainEngine.add_block(
        claim_id=claim.id,
        action="PAYOUT_PROCESSED",
        actor_id=current_user.id,
        actor_role="Officer",
        actor_name=current_user.full_name,
        db=db,
    )
    try:
        from app.ledger.chain import append_ledger_entry
        await append_ledger_entry(
            db=db,
            claim_id=claim.id,
            decision="payout_processed",
            payload_details={"payout_amount": payout_amt, "officer_id": current_user.id}
        )
    except Exception as le_err:
        print(f"Ledger note: {le_err}")

    
    return {
        "success": True,
        "message": "Payout processed successfully",
        "claim_id": claim.id,
        "status": claim.status,
        "payout_amount": claim.payout_amount
    }



@router.get("/fraud-flags")
async def list_fraud_flags(
    severity: Optional[str] = Query(None),
    reviewed: Optional[bool] = Query(None),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_officer),
):
    query = select(FraudFlag).order_by(FraudFlag.created_at.desc())
    filters = []
    if severity:
        filters.append(FraudFlag.severity == severity)
    if reviewed is not None:
        filters.append(FraudFlag.is_reviewed == reviewed)
    if filters:
        query = query.where(and_(*filters))
    result = await db.execute(query)
    flags = result.scalars().all()
    return flags


@router.post("/fraud-flags/{flag_id}/review")
async def review_fraud_flag(
    flag_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_officer),
):
    result = await db.execute(select(FraudFlag).where(FraudFlag.id == flag_id))
    flag = result.scalar_one_or_none()
    if not flag:
        raise HTTPException(status_code=404, detail="Fraud flag not found")

    flag.is_reviewed = True
    flag.reviewed_by = current_user.id
    flag.reviewed_at = datetime.now(timezone.utc)
    await db.commit()
    return {"message": "Flag marked as reviewed"}


@router.get("/analytics")
async def get_analytics(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_officer),
):
    """Return dashboard analytics data."""
    total = await db.scalar(select(func.count(Claim.id)))
    pending = await db.scalar(select(func.count(Claim.id)).where(Claim.status == ClaimStatus.under_review))
    approved = await db.scalar(select(func.count(Claim.id)).where(Claim.status == ClaimStatus.approved))
    rejected = await db.scalar(select(func.count(Claim.id)).where(Claim.status == ClaimStatus.rejected))
    fraud_alerts = await db.scalar(select(func.count(FraudFlag.id)).where(FraudFlag.is_reviewed == False))

    # Claims by type
    by_type_result = await db.execute(
        select(Claim.claim_type, func.count(Claim.id).label("count"))
        .group_by(Claim.claim_type)
    )
    by_type = [{"type": row.claim_type, "count": row.count} for row in by_type_result]

    return {
        "total_claims": total,
        "pending_review": pending,
        "approved": approved,
        "rejected": rejected,
        "fraud_alerts": fraud_alerts,
        "by_damage_type": by_type,
    }


# ---------------------------------------------------------------------------
# Farmer registration (officer-initiated)
# ---------------------------------------------------------------------------

class FarmerCreateRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=200)
    phone: str = Field(..., pattern=r"^[6-9]\d{9}$")
    aadhaar_number: Optional[str] = Field(None, pattern=r"^\d{12}$")
    village: Optional[str] = Field(None, max_length=100)
    district: Optional[str] = Field(None, max_length=100)
    state: Optional[str] = Field(None, max_length=100)

    @field_validator("phone", "aadhaar_number", mode="before")
    @classmethod
    def _normalise_digits(cls, value, info: ValidationInfo):
        """Accept "+91 93443 54338" or "9344-354-338" and keep only the digits."""
        if value is None:
            return value
        digits = "".join(ch for ch in str(value) if ch.isdigit())
        if not digits:
            return None
        if info.field_name == "phone" and len(digits) == 12 and digits.startswith("91"):
            return digits[2:]
        return digits


class FarmerOut(BaseModel):
    id: int
    full_name: str
    phone: str
    role: str
    village: Optional[str] = None
    district: Optional[str] = None
    state: Optional[str] = None
    is_active: bool
    created_at: Optional[datetime] = None


def _farmer_out(user: User) -> FarmerOut:
    return FarmerOut(
        id=user.id,
        full_name=user.full_name,
        phone=user.phone,
        role=user.role.value if hasattr(user.role, "value") else str(user.role),
        village=user.village,
        district=user.district,
        state=user.state,
        is_active=bool(user.is_active),
        created_at=user.created_at,
    )


@router.post("/farmers", response_model=FarmerOut, status_code=201)
async def register_farmer(
    req: FarmerCreateRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_officer),
):
    """
    Registers a farmer mobile number so that farmer can sign in with an SMS OTP.
    The mobile number is the login identifier; farmers never set a password.
    """
    cleaned = clean_phone_number(req.phone)

    existing = (await db.execute(select(User).where(User.phone == cleaned))).scalars().first()
    if existing:
        role = existing.role.value if hasattr(existing.role, "value") else str(existing.role)
        raise HTTPException(
            status_code=409,
            detail=f"+91 {cleaned} is already registered as a {role}.",
        )

    if req.aadhaar_number:
        dup_aadhaar = (
            await db.execute(select(User).where(User.aadhaar_number == req.aadhaar_number))
        ).scalars().first()
        if dup_aadhaar:
            raise HTTPException(
                status_code=409,
                detail="That Aadhaar number is already linked to another account.",
            )

    farmer = User(
        full_name=req.full_name.strip(),
        phone=cleaned,
        role=UserRole.farmer,
        aadhaar_number=req.aadhaar_number or None,
        village=(req.village or "").strip() or None,
        district=(req.district or "").strip() or None,
        state=(req.state or "").strip() or None,
        # No password at all: this account signs in with a mobile OTP only.
        password_hash=None,
        is_active=True,
    )
    db.add(farmer)
    await db.commit()
    await db.refresh(farmer)
    return _farmer_out(farmer)


@router.get("/farmers", response_model=List[FarmerOut])
async def list_farmers(
    search: Optional[str] = Query(None),
    skip: int = Query(0, ge=0),
    limit: int = Query(50, le=200),
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(require_officer),
):
    query = select(User).where(User.role == UserRole.farmer).order_by(User.id.desc())
    if search:
        pattern = f"%{search.strip()}%"
        query = query.where(
            or_(
                User.full_name.ilike(pattern),
                User.phone.ilike(pattern),
                User.village.ilike(pattern),
                User.district.ilike(pattern),
            )
        )
    result = await db.execute(query.offset(skip).limit(limit))
    return [_farmer_out(u) for u in result.scalars().all()]
