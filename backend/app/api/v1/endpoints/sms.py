from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.services.sms_advisory import generate_sms_risk_advisory, generate_sms_copilot_response, generate_ussd_response

router = APIRouter()

class SMSAdvisoryRequest(BaseModel):
    mobile: str
    farm_id: int
    language: Optional[str] = "en-IN"

class SMSCopilotRequest(BaseModel):
    mobile: str
    query: str
    language: Optional[str] = "en-IN"

class USSDRequest(BaseModel):
    mobile: str
    code: str = "1"
    language: Optional[str] = "en-IN"
    farm_id: Optional[int] = None

@router.post("/advisory")
async def send_sms_advisory_endpoint(
    payload: SMSAdvisoryRequest,
    db: AsyncSession = Depends(get_db)
):
    """
    Sends or returns a concise 2-3 line SMS advisory for feature-phone users.
    """
    try:
        res = await generate_sms_risk_advisory(
            mobile=payload.mobile,
            farm_id=payload.farm_id,
            db=db,
            language=payload.language or "en-IN"
        )
        return res
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/copilot")
async def send_sms_copilot_endpoint(
    payload: SMSCopilotRequest,
    db: AsyncSession = Depends(get_db)
):
    """
    Processes SMS query from feature phone and returns SMS-length reply (<=160 chars).
    """
    try:
        res = await generate_sms_copilot_response(
            mobile=payload.mobile,
            query=payload.query,
            db=db,
            language=payload.language or "en-IN"
        )
        return res
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.post("/ussd")
async def send_ussd_endpoint(
    payload: USSDRequest,
    db: AsyncSession = Depends(get_db)
):
    """
    Processes USSD shortcode request from feature phone simulator (code 1, 2, 3, or 4).
    Returns concise SMS reply (<= 160 characters).
    """
    try:
        res = await generate_ussd_response(
            mobile=payload.mobile,
            code=payload.code,
            db=db,
            language=payload.language or "en-IN",
            farm_id=payload.farm_id
        )
        return res
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))
