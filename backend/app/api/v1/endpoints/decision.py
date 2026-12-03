from typing import Optional, Dict, Any
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.decision.engine import evaluate_traffic_light, apply_traffic_light_decision
from app.models.claim import Claim
from app.models.farm import Farm
from app.models.damage_assessment import DamageAssessment
from pydantic import BaseModel

router = APIRouter(prefix="/decision", tags=["Traffic Light"])

@router.post("/evaluate/{claim_id}")
async def evaluate_claim(claim_id: int, db: AsyncSession = Depends(get_db)):
    return await evaluate_traffic_light(claim_id, db)


class ApplyDecisionRequest(BaseModel):
    override_signals: Optional[Dict[str, Any]] = None
    override_fraud_checks: Optional[Dict[str, Any]] = None
    claim_type_override: Optional[str] = None

@router.post("/apply/{claim_id}")
async def apply_claim_decision(
    claim_id: int,
    req: ApplyDecisionRequest,
    db: AsyncSession = Depends(get_db),
):
    """Run the traffic-light decision and apply the auto-action to the claim:
    GREEN -> auto-close, YELLOW -> field agent dispatch, RED -> instant payout.
    Accepts override signals for demo/testing so each path can be forced."""
    result = await apply_traffic_light_decision(
        claim_id, db,
        override_signals=req.override_signals,
        override_fraud_checks=req.override_fraud_checks,
        claim_type_override=req.claim_type_override,
    )
    claim = (await db.execute(select(Claim).where(Claim.id == claim_id))).scalar_one()
    return {
        "light": result["light"],
        "score": result["score"],
        "auto_action": result["auto_action"],
        "new_status": claim.status,
        "message": result["message"],
        "sensors": result["ai_evidence"].get("sensors", []),
        "payout_record_id": claim.payout_record_id,
        "field_agent_dispatch_id": claim.field_agent_dispatch_id,
    }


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
