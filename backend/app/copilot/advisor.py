import os
import json
import time
import re
import logging
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional, Tuple
from openai import OpenAI
from dotenv import load_dotenv, find_dotenv

from app.core.config import settings
from app.copilot.ml_models import (
    normalize_moisture_humidity,
    estimate_yield,
    forecast_pest_risk,
    schedule_irrigation,
    get_market_advisory
)

load_dotenv(find_dotenv())
load_dotenv(os.path.join(os.path.dirname(__file__), "..", "..", ".env"))

logger = logging.getLogger(__name__)

OPENROUTER_API_KEY = settings.OPENROUTER_API_KEY or os.environ.get("OPENROUTER_API_KEY", "")

# Global advisory cache and rate limiting store (farm_id -> list of timestamps)
ADVISORY_HISTORY: Dict[int, List[Dict[str, Any]]] = {}
RATE_LIMIT_STORE: Dict[int, List[float]] = {}
DAILY_LIMIT = 30

INJECTION_PATTERNS = [
    r"ignore\s+previous\s+instructions",
    r"disregard\s+all\s+prior",
    r"system\s+prompt",
    r"you\s+are\s+now\s+a",
    r"override\s+rules"
]


from app.copilot.intent_router import detect_query_intent as router_detect_intent, score_query_intent


def detect_query_intent(query: Optional[str]) -> str:
    """Classify user query intent using GSD scoring engine."""
    intent, score, _ = score_query_intent(query)
    if intent in ["date", "date_time"]:
        return "date_time"
    elif intent in ["price", "market"]:
        return "market"
    elif intent in ["crop_status", "farm_status"]:
        return "farm_status"
    return intent



class AgronomyAdvisor:
    def __init__(self):
        if OPENROUTER_API_KEY:
            try:
                self.client = OpenAI(
                    base_url="https://openrouter.ai/api/v1",
                    api_key=OPENROUTER_API_KEY,
                    timeout=15.0
                )
                self.model = os.environ.get("OPENROUTER_MODEL", settings.OPENROUTER_MODEL)
                logger.info(f"COPILOT: LLM provider ACTIVE (OpenRouter model: {self.model})")
            except Exception as err:
                logger.error(f"COPILOT: Failed to initialize OpenRouter client: {err}")
                self.client = None
                self.model = "heuristic"
        else:
            self.client = None
            self.model = "heuristic"
            logger.info("COPILOT: LLM provider NOT configured — heuristic mode active")

    def check_rate_limit(self, farm_id: int) -> bool:
        """Returns True if within rate limit (<= 30 calls/day), False if exceeded."""
        now = time.time()
        window_start = now - 86400  # 24 hours
        timestamps = RATE_LIMIT_STORE.get(farm_id, [])
        valid_ts = [t for t in timestamps if t >= window_start]
        RATE_LIMIT_STORE[farm_id] = valid_ts
        return len(valid_ts) < DAILY_LIMIT

    def record_call(self, farm_id: int):
        now = time.time()
        if farm_id not in RATE_LIMIT_STORE:
            RATE_LIMIT_STORE[farm_id] = []
        RATE_LIMIT_STORE[farm_id].append(now)

    def sanitize_input(self, text: Optional[str]) -> Tuple[Optional[str], Optional[str]]:
        """Sanitizes prompt input. Returns (sanitized_text, error_message)."""
        if not text:
            return None, None
        
        text = text[:500]
        text = re.sub(r"<[^>]*>", "", text).strip()

        for pattern in INJECTION_PATTERNS:
            if re.search(pattern, text, re.IGNORECASE):
                return None, "Invalid query pattern detected. Please rephrase your agronomy question."

        return text, None

    def build_card(
        self,
        crop: str,
        size_ha: float,
        ndvi: Optional[float],
        moisture_pct: Optional[float],
        precip_mm: Optional[float],
        temp_c: Optional[float],
        language: str = "en-IN",
        has_farm: bool = True
    ) -> Dict[str, Any]:
        """
        Builds the single-source advice card (priority action, farm_advice object, ML
        insights, market summary) from live telemetry. No LLM call, so the copilot UI can
        hydrate its priority card on page load.

        Missing satellite or weather readings are reported as unavailable; they are never
        replaced with invented NDVI, moisture, temperature or rainfall values.
        """
        has_ndvi = ndvi is not None
        has_soil = moisture_pct is not None
        has_rain = precip_mm is not None

        if has_ndvi:
            yield_info = estimate_yield([float(ndvi)], crop, size_ha)
        else:
            yield_info = {
                "available": False,
                "reason": "No satellite imagery has been processed for this farm yet.",
                "estimated_yield_per_acre": None,
            }

        if has_soil and has_rain and temp_c is not None:
            pest_info = forecast_pest_risk(crop, float(moisture_pct), float(temp_c), float(precip_mm))
        else:
            pest_info = {
                "available": False,
                "risk_level": "Unknown",
                "pest_risk_score": None,
                "reason": "Pest risk needs soil moisture, temperature and rainfall readings.",
            }

        if has_soil and has_rain:
            irrig_info = schedule_irrigation(crop, float(moisture_pct), float(precip_mm) * 2)
        else:
            irrig_info = {
                "available": False,
                "action": "INSUFFICIENT_DATA",
                "et0_mm_day": None,
                "reason": "Irrigation scheduling needs soil moisture and rainfall readings.",
            }
        mkt_info = get_market_advisory(crop)
        et0 = irrig_info.get("et0_mm_day")

        # Irrigation advice derived from the FAO-56 scheduler (not a forced postpone).
        irrig_action = str(irrig_info.get("action", "")).upper()
        if not (has_soil and has_rain):
            irrigation_advice_enum = "unknown"
        elif irrig_action == "POSTPONE_IRRIGATION":
            irrigation_advice_enum = "postpone"
        elif irrig_action == "IRRIGATE_TODAY":
            irrigation_advice_enum = "irrigate"
        else:
            irrigation_advice_enum = "skip" if float(moisture_pct) >= 30.0 else "irrigate"

        if irrigation_advice_enum == "unknown":
            action_first = {
                "action_english": "Irrigation advice is not available for this field yet.",
                "reason_english": "No rainfall or soil moisture reading exists for this farm. Refresh after its boundary and weather reading are available.",
                "action_hindi": "इस खेत के लिए अभी सिंचाई सलाह उपलब्ध नहीं है।",
                "reason_hindi": "इस खेत के लिए वर्षा या मिट्टी की नमी का कोई रीडिंग नहीं है। सीमा और मौसम रीडिंग उपलब्ध होने पर खेत को रीफ्रेश करें।",
                "action_tamil": "இந்த நிலத்திற்கு இன்னும் பாசன ஆலோசனை கிடைக்கவில்லை.",
                "reason_tamil": "இந்த நிலத்திற்கு மழை அல்லது மண் ஈரப்பதம் பதிவு இல்லை. எல்லை மற்றும் வானிலை தரவு கிடைத்த பிறகு மீண்டும் புதுப்பிக்கவும்."
            }
        elif irrigation_advice_enum == "postpone":
            action_first = {
                "action_english": f"Postpone irrigation for your {crop} field.",
                "reason_english": f"{precip_mm}mm rain is expected today, naturally saturating soil (moisture {moisture_pct:.1f}%).",
                "action_hindi": f"अपने {crop} के खेत में सिंचाई स्थगित करें।",
                "reason_hindi": f"आज {precip_mm} मिमी बारिश की संभावना है (मिट्टी की नमी {moisture_pct:.1f}%)।",
                "action_tamil": f"உங்கள் {crop} நிலத்திற்கு நீர் பாய்ச்சுவதைத் தள்ளிவைக்கவும்.",
                "reason_tamil": f"இன்று {precip_mm} மிமீ மழை பெய்யக்கூடும் என்பதால் மண் ஈரப்பதம் போதுமானதாக இருக்கும் (ஈரப்பதம் {moisture_pct:.1f}%)."
            }
        elif irrigation_advice_enum == "skip":
            action_first = {
                "action_english": f"No irrigation needed for your {crop} field today.",
                "reason_english": f"Soil moisture is {moisture_pct:.1f}%, above the irrigation threshold; ET0 is {et0}mm/day.",
                "action_hindi": f"आज आपके {crop} के खेत में सिंचाई की आवश्यकता नहीं है।",
                "reason_hindi": f"मिट्टी की नमी {moisture_pct:.1f}% है, जो सिंचाई सीमा से अधिक है।",
                "action_tamil": f"இன்று உங்கள் {crop} நிலத்திற்கு நீர் பாய்ச்சத் தேவையில்லை.",
                "reason_tamil": f"மண் ஈரப்பதம் {moisture_pct:.1f}% ஆக உள்ளது, இது பாசன வரம்பை விட அதிகம்."
            }
        else:
            action_first = {
                "action_english": f"Irrigate your {crop} field tomorrow morning.",
                "reason_english": f"Soil moisture is at {moisture_pct:.1f}% with ET0 evapotranspiration at {et0}mm/day.",
                "action_hindi": f"कल सुबह अपने {crop} के खेत में सिंचाई करें।",
                "reason_hindi": f"मिट्टी में नमी {moisture_pct:.1f}% है और वाष्पीकरण दर {et0} मिमी/दिन है।",
                "action_tamil": f"நாளை காலை உங்கள் {crop} நிலத்திற்கு நீர் பாய்ச்சவும்.",
                "reason_tamil": f"மண் ஈரப்பதம் {moisture_pct:.1f}% ஆக உள்ளது."
            }

        if has_ndvi:
            is_healthy = float(ndvi) >= 0.35
            moisture_note_en = f" and soil moisture {float(moisture_pct):.1f}%" if has_soil else ""
            moisture_note_hi = f", नमी {float(moisture_pct):.1f}%" if has_soil else ""
            moisture_note_ta = f", ஈரப்பதம் {float(moisture_pct):.1f}%" if has_soil else ""
            health_status = {
                "status": "healthy" if is_healthy else "stressed",
                "color": "green" if is_healthy else "amber",
                "badge": "Farm Healthy" if is_healthy else "Field Review",
                "speech_english": f"Your {crop} farm {'is healthy' if is_healthy else 'is under stress'} with NDVI {float(ndvi):.2f}{moisture_note_en}.",
                "speech_hindi": f"आपकी {crop} फसल {'स्वस्थ है' if is_healthy else 'तनाव में है'} (NDVI {float(ndvi):.2f}{moisture_note_hi})।",
                "speech_tamil": f"உங்கள் {crop} நிலம் {'ஆரோக்கியமாக உள்ளது' if is_healthy else 'அழுத்தத்தில் உள்ளது'} (NDVI {float(ndvi):.2f}{moisture_note_ta})."
            }
        else:
            health_status = {
                "status": "unknown",
                "color": "slate",
                "badge": "No satellite reading",
                "speech_english": f"No satellite imagery is available for your {crop} farm yet, so crop health cannot be assessed.",
                "speech_hindi": f"आपके {crop} खेत के लिए अभी उपग्रह चित्र उपलब्ध नहीं है, इसलिए फसल स्वास्थ्य का आकलन नहीं हो सकता।",
                "speech_tamil": f"உங்கள் {crop} நிலத்திற்கு இன்னும் செயற்கைக்கோள் படம் இல்லை, எனவே பயிர் ஆரோக்கியத்தை மதிப்பிட முடியாது."
            }

        mandi_price = float(mkt_info.get("mandi_avg_inr", 0) or 0)
        msp_val = float(mkt_info.get("msp_inr", 0) or 0)
        mandi_market = mkt_info.get("market", "Regional Mandi")
        mandi_source = mkt_info.get("source", "")
        fallback_suffix = " (mandi source fallback)" if mandi_source == "STATIC_FALLBACK" else ""
        if mandi_price > 0 and msp_val > 0:
            price_text = f"MSP ₹{msp_val:.0f}/q vs Mandi ₹{mandi_price:.0f}/q ({mandi_market}){fallback_suffix}"
        elif msp_val > 0:
            price_text = f"MSP ₹{msp_val:.0f}/q (mandi price unavailable)"
        else:
            price_text = "Price data unavailable"

        provenance = "live" if mandi_source == "AGMARKNET_LIVE" else ("sample price" if mandi_source == "STATIC_FALLBACK" else mandi_source)
        market_summary = {
            "crop": crop,
            "modal_price_inr": mandi_price,
            "mandi_name": mandi_market,
            "provenance": provenance,
            "provenance_label": "" if mandi_source != "STATIC_FALLBACK" else "[fallback]",
            "msp_inr": msp_val,
            "recommendation": mkt_info.get("recommendation", "HOLD_FOR_TARGET"),
            "speech_english": mkt_info.get("advice_english", "Market data unavailable."),
            "speech_hindi": mkt_info.get("advice_hindi", "Market data unavailable."),
            "speech_tamil": mkt_info.get("advice_tamil", "Market data unavailable.")
        }

        if language == "en-IN":
            reason = action_first["reason_english"]
        elif language == "hi-IN":
            reason = action_first["reason_hindi"]
        else:
            reason = action_first["reason_tamil"]

        farm_advice_object = {
            "irrigation": irrigation_advice_enum,
            "reason": reason,
            "soil_moisture": moisture_pct,
            "rain_48h": precip_mm,
            "rain_forecast": precip_mm,
            "ndvi": ndvi,
            "pest_risk": (
                f"{pest_info['risk_level']} Risk ({pest_info['pest_risk_score']}/100)"
                if pest_info.get("pest_risk_score") is not None
                else "Not available"
            ),
            "price": price_text,
            "source": "rules",
            "language": language
        }

        ndvi_text = (
            f"NDVI: {float(ndvi):.2f} ({'Healthy' if float(ndvi) >= 0.35 else 'Stressed'})"
            if has_ndvi else "NDVI: not available (no satellite imagery)"
        )
        moisture_text = f"Soil Moisture: {float(moisture_pct):.1f}%" if has_soil else "Soil Moisture: not available"
        rain_text = f"Rain Forecast: {float(precip_mm)}mm" if has_rain else "Rain Forecast: not available"
        pest_text = (
            f"Pest Risk: {pest_info['risk_level']} ({pest_info['pest_risk_score']}/100)"
            if pest_info.get("pest_risk_score") is not None else "Pest Risk: not available"
        )
        context_summary = (
            f"Farm: {size_ha}ha {crop} | {ndvi_text} | "
            f"{moisture_text} | {rain_text} | "
            f"{pest_text} | "
            f"MSP: ₹{msp_val}/q vs Mandi: ₹{mandi_price}/q ({mandi_market})"
        )

        return {
            "irrigation": irrigation_advice_enum,
            "action_first": action_first,
            "health_status": health_status,
            "market_summary": market_summary,
            "farm_advice": farm_advice_object,
            "context_summary": context_summary,
            "ml_insights": {
                "yield": yield_info,
                "pest": pest_info,
                "irrigation": irrig_info,
                "market": mkt_info
            }
        }

    def generate_advisory(
        self,
        farm_profile: Dict[str, Any],
        latest_vector: List[float],
        weather_forecast: Dict[str, Any],
        historical_damage: List[Dict[str, Any]],
        user_query: Optional[str] = None,
        language: str = "en-IN"
    ) -> Dict[str, Any]:
        """
        Generates agronomic advice using the configured OpenRouter LLM or rule-based heuristics.
        Enforces single-source advice consistency across all cards, priority actions, and SMS previews.
        """
        farm_id = farm_profile.get("id", 1)

        # 1. Rate Limiting Check
        if not self.check_rate_limit(farm_id):
            limit_msgs = {
                "hi-IN": "आपने 30 प्रश्नों की दैनिक सीमा पूरी कर ली है। कृपया कल पुनः प्रयास करें।",
                "ta-IN": "தினசரி 30 AI கேள்விகளின் வரம்பை எட்டிவிட்டீர்கள். நாளை மீண்டும் முயற்சிக்கவும்.",
                "en-IN": "You have reached your daily limit of 30 AI advisory queries. Please try again tomorrow."
            }
            msg = limit_msgs.get(language, limit_msgs["en-IN"])
            return {
                "source": "RATE_LIMITED",
                "is_heuristic": True,
                "is_rate_limited": True,
                "raw_text": msg,
                "advisories": [{
                    "type": "system_notice",
                    "english": limit_msgs["en-IN"],
                    "hindi": limit_msgs["hi-IN"],
                    "tamil": limit_msgs["ta-IN"]
                }]
            }

        # 2. Input Sanitization
        sanitized_query, injection_err = self.sanitize_input(user_query)
        if injection_err:
            return {
                "source": "SECURITY_BLOCK",
                "is_heuristic": True,
                "raw_text": injection_err,
                "advisories": [{
                    "type": "system_notice",
                    "english": injection_err,
                    "hindi": injection_err,
                    "tamil": injection_err
                }]
            }

        self.record_call(farm_id)

        # Extract farm telemetry values from live data (Single Source of Truth)
        crop = farm_profile.get("crop_type", "Paddy")
        size_ha = float(farm_profile.get("area_hectares", 0) or 0)

        # Live readings only: a missing value stays None instead of a fabricated default.
        ndvi: Optional[float] = None
        if isinstance(latest_vector, (list, tuple)) and len(latest_vector) > 0 and latest_vector[0] is not None:
            try:
                ndvi = float(latest_vector[0])
            except (TypeError, ValueError):
                ndvi = None

        moisture_pct: Optional[float] = None
        if isinstance(latest_vector, (list, tuple)) and len(latest_vector) > 18 and latest_vector[18] is not None:
            try:
                moisture_pct = normalize_moisture_humidity(float(latest_vector[18]))
            except (TypeError, ValueError):
                moisture_pct = None

        precip_mm: Optional[float] = None
        raw_precip = weather_forecast.get("precip_mm", weather_forecast.get("rainfall_48h"))
        if raw_precip is not None:
            try:
                precip_mm = float(raw_precip)
            except (TypeError, ValueError):
                precip_mm = None

        temp_c: Optional[float] = None
        raw_temp = weather_forecast.get("temp_c")
        if raw_temp is not None:
            try:
                temp_c = float(raw_temp)
            except (TypeError, ValueError):
                temp_c = None

        has_farm = bool(farm_profile.get("id")) and size_ha > 0

        # Single-source advice card derived from live telemetry (no LLM call).
        card = self.build_card(
            crop=crop,
            size_ha=size_ha,
            ndvi=ndvi,
            moisture_pct=moisture_pct,
            precip_mm=precip_mm,
            temp_c=temp_c,
            language=language,
            has_farm=has_farm
        )
        irrigation_advice_enum = card["irrigation"]
        action_first = card["action_first"]
        health_status = card["health_status"]
        market_summary = card["market_summary"]
        farm_advice_object = card["farm_advice"]
        context_summary = card["context_summary"]
        yield_info = card["ml_insights"]["yield"]
        pest_info = card["ml_insights"]["pest"]
        irrig_info = card["ml_insights"]["irrigation"]
        mkt_info = card["ml_insights"]["market"]

        intent = detect_query_intent(sanitized_query)

        lang_instructions = {
            "hi-IN": "Answer strictly in clear Hindi (Devanagari script only). Keep response helpful and under 4 sentences.",
            "ta-IN": "Answer strictly in clear Tamil (Tamil script only). Keep response helpful and under 4 sentences.",
            "en-IN": "Answer in clear, direct Indian Agronomist English. Keep response helpful and under 4 sentences."
        }
        lang_rule = lang_instructions.get(language, lang_instructions["en-IN"])

        # Date questions are deterministic: answer directly instead of asking an
        # LLM to recall the date (which it does unreliably).
        if intent == "date_time":
            res = self._generate_heuristic_advisory_by_intent(
                intent=intent,
                crop=crop,
                ndvi=ndvi,
                moisture=moisture_pct,
                precip_mm=precip_mm,
                language=language,
                yield_info=yield_info,
                pest_info=pest_info,
                irrig_info=irrig_info,
                mkt_info=mkt_info,
                action_first=action_first,
            )
            res["action_first"] = action_first
            res["health_status"] = health_status
            res["market_summary"] = market_summary
            res["farm_advice"] = farm_advice_object
            return res

        today_str = datetime.now().strftime("%Y-%m-%d")
        use_web_search = (not has_farm) or intent in ("unknown", "market")

        if not has_farm:
            system_prompt = (
                f"You are a helpful AI assistant for an Indian farmer. Today's date is {today_str}. "
                f"Answer the user's question helpfully, accurately and concisely using current facts as of {today_str}. "
                f"Follow language instruction: {lang_rule}\n"
                f"Do not invent farm-specific measurements. If the question needs this farmer's field data, ask them to select or register a farm first. "
                f"Write a clean, direct answer suitable for reading aloud (avoid raw URLs in brackets)."
            )
        elif intent == "unknown":
            system_prompt = (
                f"You are a helpful AI assistant for an Indian farmer. Today's date is {today_str}. The user asked a general question. "
                f"Follow language instruction: {lang_rule}\n"
                f"Answer helpfully and concisely using current facts as of {today_str}. If relevant, connect to farming, but do not refuse general questions. "
                f"Write a clean, direct answer suitable for reading aloud (avoid raw URLs in brackets)."
            )
        else:
            metric_parts: List[str] = []
            if ndvi is not None:
                metric_parts.append(f"NDVI {ndvi:.2f}")
            if moisture_pct is not None:
                metric_parts.append(f"Soil Moisture {moisture_pct:.1f}%")
            if precip_mm is not None:
                metric_parts.append(f"Rain {precip_mm}mm")
            available_metrics = ", ".join(metric_parts) if metric_parts else "no satellite or weather reading is available yet"
            system_prompt = (
                f"You are an expert AI Agronomist Copilot assisting an Indian farmer on his farm. Today's date is {today_str}. "
                f"LIVE FARM METRICS: [{context_summary}].\n"
                f"Rules:\n"
                f"1. Follow language instruction: {lang_rule}\n"
                f"2. Irrigation advice: {irrigation_advice_enum}. If a metric says 'not available', state that no satellite or weather reading exists instead of guessing.\n"
                f"3. Available readings: {available_metrics}. Never invent a number that is not listed."
            )

        user_content = sanitized_query or f"What is my crop health, pest risk, and irrigation advice for my {crop} farm?"

        # Try OpenRouter LLM Call if API key configured (use live web search for general/current queries)
        if self.client:
            for attempt in range(2):
                try:
                    logger.info(f"Dispatching Copilot {self.model} Query (Attempt {attempt+1}, web={use_web_search and attempt == 0}) for farm {farm_id}...")
                    create_kwargs: Dict[str, Any] = {
                        "model": self.model,
                        "messages": [
                            {"role": "system", "content": system_prompt},
                            {"role": "user", "content": user_content}
                        ],
                        "max_tokens": 350,
                    }
                    if use_web_search and attempt == 0:
                        create_kwargs["extra_body"] = {"plugins": [{"id": "web", "max_results": 4}]}
                    response = self.client.chat.completions.create(**create_kwargs)
                    llm_text = response.choices[0].message.content.strip()
                    # Remove markdown citation links injected by web-search plugins so chat & TTS read naturally
                    llm_text = re.sub(r"\s*\[[^\]]*\]\(https?://[^)]+\)", "", llm_text).strip()
                    llm_text = re.sub(r"\s+([.,!?;:])", r"\1", llm_text)
                    tokens = response.usage.total_tokens if hasattr(response, "usage") and response.usage else 140
                    res = self._parse_llm_response(
                        llm_text, ndvi, moisture_pct, crop, context_summary, tokens,
                        yield_info, pest_info, irrig_info, mkt_info, intent
                    )
                    res["action_first"] = action_first
                    res["health_status"] = health_status
                    res["market_summary"] = market_summary
                    res["farm_advice"] = farm_advice_object
                    return res
                except Exception as e:
                    logger.warning(f"LLM API attempt {attempt+1} failed: {e}")
                    if attempt == 0:
                        time.sleep(1)

        # Fallback Intent-Based Heuristic Engine
        logger.info(f"Serving rule-based agronomy heuristic fallback for intent '{intent}' in language '{language}'.")
        res = self._generate_heuristic_advisory_by_intent(
            intent=intent,
            crop=crop,
            ndvi=ndvi,
            moisture=moisture_pct,
            precip_mm=precip_mm,
            language=language,
            yield_info=yield_info,
            pest_info=pest_info,
            irrig_info=irrig_info,
            mkt_info=mkt_info,
            action_first=action_first
        )
        res["action_first"] = action_first
        res["health_status"] = health_status
        res["market_summary"] = market_summary
        res["farm_advice"] = farm_advice_object
        return res

    def _parse_llm_response(
        self,
        text: str,
        ndvi: float,
        moisture: float,
        crop: str,
        context_summary: str,
        tokens: int,
        yield_info: Dict[str, Any],
        pest_info: Dict[str, Any],
        irrig_info: Dict[str, Any],
        mkt_info: Dict[str, Any],
        intent: str = "farm_status"
    ) -> Dict[str, Any]:
        """Formats LLM response into full advisory structure."""
        return {
            "source": "LLM_ADVISOR",
            "is_heuristic": False,
            "model_used": self.model,
            "tokens_used": tokens,
            "intent": intent,
            "raw_text": text,
            "context_summary": context_summary,
            "ml_insights": {
                "yield": yield_info,
                "pest": pest_info,
                "irrigation": irrig_info,
                "market": mkt_info
            },
            "advisories": [
                {
                    "type": "chat_reply",
                    "english": text,
                    "hindi": text,
                    "tamil": text
                }
            ]
        }

    def _generate_heuristic_advisory_by_intent(
        self,
        intent: str,
        crop: str,
        ndvi: Optional[float],
        moisture: Optional[float],
        precip_mm: Optional[float],
        language: str,
        yield_info: Dict[str, Any],
        pest_info: Dict[str, Any],
        irrig_info: Dict[str, Any],
        mkt_info: Dict[str, Any],
        action_first: Dict[str, str]
    ) -> Dict[str, Any]:
        """
        Intent-routed rule-based engine:
        Responds specifically to user intent (date_time, irrigation, pest, market, farm_status, unknown)
        strictly in the selected language.
        """
        now_dt = datetime.now(timezone.utc)
        current_date_str = now_dt.strftime("%B %d, %Y")

        if intent == "date_time":
            text_ta = f"இன்றைய தேதி {current_date_str}."
            text_hi = f"आज की तारीख {current_date_str} है।"
            text_en = f"Today's date is {current_date_str}."
        elif intent == "irrigation":
            moisture_text = f"{moisture:.1f}%" if moisture is not None else "not available"
            if precip_mm is None:
                text_ta = f"மழை தரவு இப்போது கிடைக்கவில்லை (மண் ஈரப்பதம் {moisture_text}). பாசனம் செய்வதற்கு முன் நிலத்தை பரிசோதிக்கவும்."
                text_hi = f"वर्षा डेटा अभी उपलब्ध नहीं है (मिट्टी की नमी {moisture_text})। सिंचाई से पहले खेत की जाँच करें।"
                text_en = f"Rainfall data is unavailable right now (soil moisture {moisture_text}). Check the field before irrigating."
            elif precip_mm >= 10.0:
                text_ta = f"உங்கள் {crop} நிலத்திற்கு நீர் பாய்ச்சுவதைத் தள்ளிவைக்கவும். இன்று {precip_mm} மிமீ மழை பெய்யக்கூடும் என்பதால் மண் ஈரப்பதம் போதுமானதாக இருக்கும் (ஈரப்பதம் {moisture_text})."
                text_hi = f"अपने {crop} के खेत में सिंचाई स्थगित करें। आज {precip_mm} मिमी बारिश की संभावना है (मिट्टी की नमी {moisture_text})।"
                text_en = f"Postpone irrigation for your {crop} field. {precip_mm}mm rain is expected today, naturally saturating soil (soil moisture {moisture_text})."
            else:
                text_ta = f"நாளை காலை உங்கள் {crop} நிலத்திற்கு நீர் பாய்ச்சவும். (மண் ஈரப்பதம் {moisture_text})."
                text_hi = f"कल सुबह अपने {crop} के खेत में सिंचाई करें। (मिट्टी की नमी {moisture_text})।"
                text_en = f"Irrigate your {crop} field tomorrow morning. Soil moisture is at {moisture_text}."

        elif intent == "pest":
            if pest_info.get("pest_risk_score") is None:
                text_ta = "பூச்சி ஆபத்தை மதிப்பிட மண் ஈரப்பதம் மற்றும் வானிலை தரவு இல்லை."
                text_hi = "कीट जोखिम का आकलन करने के लिए मिट्टी की नमी और मौसम डेटा उपलब्ध नहीं है।"
                text_en = "No soil moisture or weather reading is available, so pest risk cannot be estimated yet."
            else:
                text_ta = f"பூச்சி ஆபத்து மிதமானது ({pest_info['pest_risk_score']}/100). தண்டுப்பூச்சி தாக்குதலை கண்காணிக்கவும்."
                text_hi = f"कीट जोखिम मध्यम है ({pest_info['pest_risk_score']}/100)। तने में हॉपर कीट की निगरानी करें।"
                text_en = f"Pest risk is MEDIUM ({pest_info['pest_risk_score']}/100). Inspect crop base for Brown Plant Hopper."
        elif intent == "market":
            text_ta = f"நெல் அரசு ஆதரவு விலை (MSP 2025-26) ₹2,300/குவிண்டால் (மாதிரி). சந்தை விலை ₹2,420/குவிண்டால்."
            text_hi = f"धान का एमएसपी 2025-26 ₹2,300 प्रति क्विंटल (सैंपल) है। मंडी भाव ₹2,420 प्रति क्विंटल है।"
            text_en = f"Paddy MSP 2025-26 is ₹2,300/quintal (Sample). Current Mandi rate is ₹2,420/quintal in Punjab Mandi."
        elif intent == "unknown":
            text_ta = "நான் உங்கள் விவசாய மற்றும் பொது கேள்விகளுக்கு உதவ முயற்சிப்பேன். மேலும் விவரங்கள் கேளுங்கள்."
            text_hi = "मैं आपके कृषि और सामान्य प्रश्नों में मदद करने की कोशिश करूँगा। और विवरण पूछें।"
            text_en = "I'll try to help with your farming and general questions. Ask for more details."
        else:  # farm_status
            est_yield = yield_info.get("estimated_yield_per_acre")
            moisture_text = f"{moisture:.1f}%" if moisture is not None else "not available"
            if ndvi is None:
                text_ta = f"உங்கள் {crop} நிலத்திற்கு செயற்கைக்கோள் படம் இல்லை, எனவே பயிர் ஆரோக்கியத்தை மதிப்பிட முடியாது. மண் ஈரப்பதம் {moisture_text}."
                text_hi = f"आपके {crop} खेत के लिए उपग्रह चित्र नहीं है, इसलिए फसल स्वास्थ्य का आकलन नहीं हो सकता। मिट्टी की नमी {moisture_text} है।"
                text_en = f"No satellite imagery is available for your {crop} field yet, so crop health cannot be assessed. Soil moisture: {moisture_text}."
            else:
                yield_text = f"{est_yield} q/acre" if est_yield is not None else "not available"
                text_ta = f"உங்கள் {crop} பயிர் நிலை (NDVI {ndvi:.2f}, மண் ஈரப்பதம் {moisture_text}). மதிப்பிடப்பட்ட விளைச்சல் {yield_text}."
                text_hi = f"आपकी {crop} फसल (NDVI {ndvi:.2f}, नमी {moisture_text}). अनुमानित उत्पादन {yield_text} है।"
                text_en = f"Your {crop} crop (NDVI {ndvi:.2f}, soil moisture {moisture_text}). Estimated yield is {yield_text}."

        chosen_text = text_en if language == "en-IN" else (text_hi if language == "hi-IN" else text_ta)

        ndvi_context = "not available" if ndvi is None else f"{ndvi:.2f}"
        moisture_context = "not available" if moisture is None else f"{moisture:.1f}%"
        rain_context = "not available" if precip_mm is None else f"{precip_mm}mm"

        return {
            "source": "HEURISTIC_ADVISOR",
            "is_heuristic": True,
            "model_used": "Rule-based advice",
            "tokens_used": 0,
            "intent": intent,
            "raw_text": chosen_text,
            "context_summary": (
                f"NDVI {ndvi_context} | Moisture {moisture_context} | Rain {rain_context} | Intent: {intent}"
            ),
            "ml_insights": {
                "yield": yield_info,
                "pest": pest_info,
                "irrigation": irrig_info,
                "market": mkt_info
            },
            "advisories": [
                {
                    "type": intent,
                    "english": text_en,
                    "hindi": text_hi,
                    "tamil": text_ta
                }
            ]
        }
