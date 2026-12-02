from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.decision.engine import evaluate_traffic_light
from app.models.claim import Claim
from app.models.farm import Farm
from app.models.damage_assessment import DamageAssessment

router = APIRouter(prefix="/decision", tags=["Traffic Light"])

@router.post("/evaluate/{claim_id}")
async def evaluate_claim(claim_id: int, db: AsyncSession = Depends(get_db)):
    return await evaluate_traffic_light(claim_id, db)


@router.get("/claim/{claim_id}")
async def get_claim_decision(claim_id: int, db: AsyncSession = Depends(get_db)):
    """Stored decision for a claim, including whether analysis has finished."""
    result = await db.execute(select(Claim).where(Claim.id == claim_id))
    claim = result.scalar_one_or_none()
    if not claim:
        raise HTTPException(status_code=404, detail="Claim not found")

    result_farm = await db.execute(select(Farm).where(Farm.id == claim.farm_id))
    farm = result_farm.scalar_one_or_none()

    result_da = await db.execute(
        select(DamageAssessment).where(DamageAssessment.claim_id == claim_id)
    )
    assessment = result_da.scalar_one_or_none()

    return {
        "claim_id": claim.id,
        "farm_name": farm.name if farm else None,
        "crop_type": getattr(farm, "crop_type", None) if farm else None,
        "status": claim.status,
        "analysis_status": claim.analysis_status,
        "analysis_error_reason": claim.analysis_error_reason,
        "ai_decision": getattr(claim, "ai_decision", None),
        "ai_evidence": getattr(claim, "ai_evidence", None),
        "ai_damage_score": claim.ai_damage_score,
        "satellite_score": assessment.satellite_score if assessment else None,
        "image_score": assessment.image_score if assessment else None,
        "weather_score": assessment.weather_score if assessment else None,
        "payout_amount": claim.payout_amount,
        "recommended_payout_amount": getattr(claim, "recommended_payout_amount", None),
    }
