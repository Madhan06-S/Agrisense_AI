import logging
import os
import shutil
import subprocess
import tempfile
import time
from functools import partial
from typing import Dict, Any, List, Optional

import anyio
from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, Form, status
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.core.database import get_db
from app.copilot.advisor import AgronomyAdvisor, ADVISORY_HISTORY, OPENROUTER_API_KEY
from app.copilot.feedback import submit_feedback, log_advisory_adoption, get_prevention_metrics
from app.copilot.delivery import dispatch_push_notification, dispatch_sms_alert
from app.copilot.ml_models import (
    diagnose_leaf_disease,
    estimate_yield,
    forecast_pest_risk,
    schedule_irrigation,
    get_market_advisory,
    normalize_moisture_humidity
)
from app.api.v1.endpoints.features import get_farm_fused_vector
from app.models.copilot_log import CopilotLog
from app.models.farm import Farm
from app.services.telemetry import get_unified_farm_telemetry

logger = logging.getLogger(__name__)
router = APIRouter()

advisor = AgronomyAdvisor()


class AdviseRequest(BaseModel):
    farm_id: int
    prompt: Optional[str] = None
    language: Optional[str] = "en-IN"
    input_type: Optional[str] = "text"  # "text" | "voice"


class LeafDiagnoseRequest(BaseModel):
    image_base64: str
    crop_type: Optional[str] = "Rice"
    language: Optional[str] = "en-IN"


class FeedbackRequest(BaseModel):
    advisory_id: str
    rating: str
    comment: str = ""
    followed: bool = False


@router.post("/advise", response_model=Dict[str, Any])
@router.post("/query", response_model=Dict[str, Any])
async def generate_farm_advisory(payload: AdviseRequest, db: AsyncSession = Depends(get_db)):

    """
    Generates agronomic advisory chat replies & actionable cards using the configured OpenRouter model
    grounded in live farm vector (NDVI, soil humidity, weather) & 5 ML algorithms.
    """
    start_time = time.time()
    try:
        from app.services.telemetry import get_unified_farm_telemetry

        telemetry = None
        if payload.farm_id and payload.farm_id > 0:
            telemetry = await get_unified_farm_telemetry(payload.farm_id, db)

        if telemetry:
            farm_profile = {
                "id": telemetry["farm_id"],
                "name": telemetry["farm_name"],
                "crop_type": telemetry["crop_type"],
                "area_hectares": telemetry["area_hectares"] or 0.0,
                "farmer_id": 1
            }
            sat_ndvi = telemetry["satellite"]["ndvi"]
            humidity_val = telemetry["weather"]["humidity"]
            weather = {
                "precip_probability": 0.0,
                "temp_c": telemetry["weather"]["temperature"],
                "precip_mm": telemetry["weather"]["rainfall_48h"]
            }
        else:
            # General question (or unknown farm): no fabricated farm metrics.
            farm_profile = {
                "id": 0,
                "name": "",
                "crop_type": "",
                "area_hectares": 0.0,
                "farmer_id": 1
            }
            sat_ndvi = None
            humidity_val = None
            weather = {"precip_probability": 0.0, "temp_c": None, "precip_mm": None}

        # Construction vector where vector[0] is NDVI and vector[18] is humidity
        vector = [sat_ndvi] + [0.0] * 17 + [humidity_val]
        historical: List[Dict[str, Any]] = []
        # generate_advisory performs blocking SDK/HTTP calls; keep it off the event loop.
        res = await anyio.to_thread.run_sync(
            partial(
                advisor.generate_advisory,
                farm_profile=farm_profile,
                latest_vector=vector,
                weather_forecast=weather,
                historical_damage=historical,
                user_query=payload.prompt,
                language=payload.language or "en-IN",
            )
        )

        latency_ms = round((time.time() - start_time) * 1000.0, 2)
        top_advisory_text = res["advisories"][0]["english"] if res["advisories"] else "Advisory processed."

        adv_id = f"ADV-{int(time.time())}-{payload.farm_id}"
        advisory_record = {
            "advisory_id": adv_id,
            "farm_id": payload.farm_id,
            "timestamp": time.time(),
            "crop": farm_profile["crop_type"],
            "advisories": res["advisories"],
            "source": res["source"],
            "model_used": res.get("model_used", "AI model"),
            "is_heuristic": res.get("is_heuristic", False),
            "is_rate_limited": res.get("is_rate_limited", False),
            "latency_ms": latency_ms,
            "context_summary": res.get("context_summary", ""),
            "raw_text": res.get("raw_text", top_advisory_text),
            "ml_insights": res.get("ml_insights", {}),
            "action_first": res.get("action_first"),
            "health_status": res.get("health_status"),
            "market_summary": res.get("market_summary"),
            "farm_advice": res.get("farm_advice")
        }

        if payload.farm_id not in ADVISORY_HISTORY:
            ADVISORY_HISTORY[payload.farm_id] = []
        ADVISORY_HISTORY[payload.farm_id].append(advisory_record)

        if payload.farm_id and payload.farm_id > 0:
            try:
                mode_str = "heuristic" if res.get("is_heuristic") else "llm"
                log_entry = CopilotLog(
                    farmer_id=farm_profile.get("farmer_id", 1),
                    farm_id=payload.farm_id,
                    query_text=payload.prompt or "System Auto-Advisory",
                    mode=mode_str,
                    response_text=top_advisory_text,
                    tokens_used=res.get("tokens_used", 0),
                    latency_ms=latency_ms,
                    language=payload.language or "en-IN"
                )
                db.add(log_entry)
                await db.commit()
            except Exception as log_err:
                logger.warning(f"Failed to save CopilotLog: {log_err}")
                await db.rollback()

        return advisory_record
    except Exception as e:
        logger.error(f"Error generating advisory: {e}")
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/advisory-card/{farm_id}", response_model=Dict[str, Any])
async def get_farm_advisory_card(
    farm_id: int,
    language: str = Query("en-IN"),
    db: AsyncSession = Depends(get_db)
):
    """
    Returns the rule-derived advice card (priority action, irrigation, pest, market) from
    live farm telemetry. No LLM call, so the copilot UI hydrates its priority card on load.
    """
    farm = (await db.execute(select(Farm).where(Farm.id == farm_id))).scalars().first()
    if not farm:
        raise HTTPException(status_code=404, detail="Farm not found")

    from app.services.telemetry import get_unified_farm_telemetry
    telemetry = await get_unified_farm_telemetry(farm_id, db)

    card = advisor.build_card(
        crop=farm.crop_type or "Rice",
        size_ha=float(farm.area_hectares or 0),
        ndvi=telemetry["satellite"]["ndvi"],
        moisture_pct=telemetry["weather"]["humidity"],
        precip_mm=telemetry["weather"]["rainfall_48h"],
        temp_c=telemetry["weather"]["temperature"],
        language=language,
        has_farm=True
    )

    return {
        "farm_id": farm.id,
        "farm_name": farm.name,
        "crop_type": farm.crop_type,
        "area_hectares": farm.area_hectares,
        "ndvi": telemetry["satellite"]["ndvi"],
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        **card
    }


@router.post("/diagnose-leaf", response_model=Dict[str, Any])
async def diagnose_leaf(payload: LeafDiagnoseRequest):
    """
    Diagnoses crop leaf disease from image input via OpenRouter Gemini Vision model or pathological heuristic.
    """
    try:
        diagnosis = await anyio.to_thread.run_sync(
            partial(
                diagnose_leaf_disease,
                image_base64=payload.image_base64,
                crop_type=payload.crop_type or "Rice",
                openrouter_api_key=OPENROUTER_API_KEY,
            )
        )
        return {
            "status": "success",
            "diagnosis": diagnosis
        }
    except Exception as e:
        logger.error(f"Error diagnosing leaf image: {e}")
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/insights/{farm_id}", response_model=Dict[str, Any])
async def get_farm_insights(farm_id: int, db: AsyncSession = Depends(get_db)):
    """
    Returns farm-specific insights computed from the unified telemetry payload.

    Every input is a real reading. An insight that depends on a missing reading is
    returned as null instead of being estimated from placeholder values.
    """
    try:
        telemetry = await get_unified_farm_telemetry(farm_id, db)
        if telemetry is None:
            raise HTTPException(status_code=404, detail="Farm not found")

        crop = telemetry["crop_type"]
        area = telemetry["area_hectares"]
        ndvi = telemetry["satellite"]["ndvi"]
        weather = telemetry["weather"]
        moisture = weather.get("humidity")
        temperature = weather.get("temperature")
        rain_48h = weather.get("rainfall_48h")
        rain_7day = weather.get("rain_forecast_7day_mm")

        yield_data = estimate_yield([ndvi], crop, area) if ndvi is not None and area is not None else None
        pest_data = (
            forecast_pest_risk(crop, moisture, temperature, rain_48h)
            if None not in (moisture, temperature, rain_48h) else None
        )
        irrig_data = (
            schedule_irrigation(crop, moisture, rain_7day)
            if None not in (moisture, rain_7day) else None
        )
        market_data = get_market_advisory(crop)

        return {
            "farm_id": farm_id,
            "crop_type": crop,
            "area_hectares": area,
            "ndvi": ndvi,
            "soil_humidity_pct": moisture,
            "insights": {
                "yield": yield_data,
                "pest_risk": pest_data,
                "irrigation": irrig_data,
                "market": market_data
            }
        }
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error fetching farm insights: {e}")
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/logs", response_model=List[Dict[str, Any]])
async def list_copilot_logs(limit: int = Query(50, le=200), db: AsyncSession = Depends(get_db)):
    """Returns Copilot observability audit logs."""
    result = await db.execute(
        select(CopilotLog).order_by(CopilotLog.id.desc()).limit(limit)
    )
    logs = result.scalars().all()
    return [
        {
            "id": l.id,
            "farmer_id": l.farmer_id,
            "farm_id": l.farm_id,
            "query_text": l.query_text,
            "mode": l.mode,
            "response_text": l.response_text,
            "tokens_used": l.tokens_used,
            "latency_ms": l.latency_ms,
            "language": l.language,
            "created_at": l.created_at.isoformat() if l.created_at else None
        }
        for l in logs
    ]


@router.get("/advisories/{farm_id}", response_model=List[Dict[str, Any]])
async def get_advisory_history(farm_id: int):
    return ADVISORY_HISTORY.get(farm_id, [])


@router.post("/feedback", response_model=Dict[str, Any])
async def submit_advisory_feedback(payload: FeedbackRequest):
    try:
        submit_feedback(payload.advisory_id, payload.rating, payload.comment)
        log_advisory_adoption(payload.advisory_id, payload.followed)
        return {"status": "success", "message": "Feedback recorded."}
    except Exception as e:
        logger.error(f"Error submitting advisory feedback: {e}")
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/insights", response_model=Dict[str, Any])
async def get_regional_insights():
    metrics = get_prevention_metrics()
    return {
        "status": "success",
        "regional_metrics": metrics
    }


def _transcribe_audio_bytes(raw_bytes: bytes, suffix: str, language: str) -> str:
    """Convert browser audio bytes (webm/mp4/ogg/wav) to 16kHz mono WAV and transcribe."""
    import speech_recognition as sr

    ffmpeg_bin = shutil.which("ffmpeg") or "/opt/homebrew/bin/ffmpeg"
    if not os.path.exists(ffmpeg_bin):
        raise RuntimeError("ffmpeg binary is not available on the server")

    with tempfile.TemporaryDirectory() as tmpdir:
        raw_path = os.path.join(tmpdir, f"input{suffix or '.webm'}")
        wav_path = os.path.join(tmpdir, "audio.wav")
        with open(raw_path, "wb") as f:
            f.write(raw_bytes)

        subprocess.run(
            [ffmpeg_bin, "-y", "-i", raw_path, "-ar", "16000", "-ac", "1", wav_path],
            capture_output=True,
            check=True,
            timeout=15,
        )

        recognizer = sr.Recognizer()
        with sr.AudioFile(wav_path) as source:
            audio_data = recognizer.record(source)
        return recognizer.recognize_google(audio_data, language=language or "en-IN")


@router.post("/transcribe", response_model=Dict[str, Any])
async def transcribe_voice_query(
    audio: UploadFile = File(...),
    language: str = Form("en-IN"),
):
    """Transcribe recorded farmer voice input (supports Brave/Firefox/Safari via MediaRecorder)."""
    import speech_recognition as sr

    raw_bytes = await audio.read()
    if not raw_bytes or len(raw_bytes) < 200:
        return {"text": "", "error": "No audio recorded. Tap Speak and speak into your microphone."}

    _, ext = os.path.splitext(audio.filename or "")
    try:
        text = await anyio.to_thread.run_sync(
            partial(_transcribe_audio_bytes, raw_bytes, ext or ".webm", language)
        )
        return {"text": text, "language": language}
    except sr.UnknownValueError:
        return {"text": "", "error": "Could not hear speech clearly. Please speak closer to the mic and try again."}
    except sr.RequestError as exc:
        logger.warning(f"Speech recognition upstream error: {exc}")
        raise HTTPException(status_code=503, detail="Voice transcription service temporarily unavailable")
    except Exception as exc:
        logger.error(f"Transcription failed: {exc}")
        raise HTTPException(status_code=400, detail="Could not process recorded audio")
