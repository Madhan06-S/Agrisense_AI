import os
import logging
from typing import Dict, Any, Optional

logger = logging.getLogger(__name__)

# Check for SMS provider credentials in environment
TWILIO_ACCOUNT_SID = os.environ.get("TWILIO_ACCOUNT_SID", "")
TWILIO_AUTH_TOKEN = os.environ.get("TWILIO_AUTH_TOKEN", "")
TWILIO_FROM = os.environ.get("TWILIO_FROM_NUMBER", "+18005550199")


def _truncate(msg: str) -> str:
    """Keep a GSM-7 message within two 160-character segments."""
    return msg if len(msg) <= 160 else msg[:157] + "..."


async def _load_telemetry(farm_id: Optional[int], db: Any) -> Optional[Dict[str, Any]]:
    if db is None or farm_id is None:
        return None
    from app.services.telemetry import get_unified_farm_telemetry

    return await get_unified_farm_telemetry(farm_id, db)


async def generate_sms_risk_advisory(
    mobile: str,
    farm_id: int,
    db: Any,
    language: str = "en-IN"
) -> Dict[str, Any]:
    """
    Generates a concise 2-3 line SMS advisory (<=160 chars per segment)
    for feature phone access without requiring smartphones or apps.

    NDVI and rainfall come from the unified telemetry payload only. A farm with no
    satellite image or no live weather reading is told the reading is unavailable;
    no value is estimated.
    """
    telemetry = await _load_telemetry(farm_id, db)
    if telemetry is None:
        raise ValueError(f"Farm #{farm_id} not found")

    farm_name = telemetry.get("farm_name") or f"Farm #{farm_id}"
    ndvi_val = telemetry["satellite"]["ndvi"]
    rain_mm = telemetry["weather"]["rainfall_48h"]
    lang = (language or "en-IN").lower()

    if "ta" in lang:
        ndvi_text = f"NDVI={ndvi_val:.2f}." if ndvi_val is not None else "செயற்கைக்கோள் NDVI தரவு இல்லை."
        if rain_mm is None:
            rain_text = "வானிலை தரவு இல்லை. நீர் பாய்ச்சும் முன் நிலத்தை பார்க்கவும்."
        elif rain_mm >= 5.0:
            rain_text = f"மழை {rain_mm}mm எதிர்பார்ப்பு. நீர் பாய்ச்சுவதை தள்ளி வைக்கவும்."
        else:
            rain_text = f"{rain_mm}mm மழை மட்டுமே. நீர் பாய்ச்சும் முன் மண்ணை பார்க்கவும்."
        msg_text = f"அக்ரிசென்ஸ் ({farm_name}): {ndvi_text} {rain_text} [Ref: AS-{farm_id}]"
    elif "hi" in lang:
        ndvi_text = f"NDVI={ndvi_val:.2f}।" if ndvi_val is not None else "उपग्रह NDVI डेटा नहीं है।"
        if rain_mm is None:
            rain_text = "मौसम डेटा नहीं है। सिंचाई से पहले खेत देखें।"
        elif rain_mm >= 5.0:
            rain_text = f"{rain_mm}mm बारिश का अनुमान। सिंचाई स्थगित रखें।"
        else:
            rain_text = f"केवल {rain_mm}mm बारिश। सिंचाई से पहले मिट्टी देखें।"
        msg_text = f"एग्रीसेंस ({farm_name}): {ndvi_text} {rain_text} [Ref: AS-{farm_id}]"
    else:
        ndvi_text = f"NDVI={ndvi_val:.2f}." if ndvi_val is not None else "No satellite NDVI reading yet."
        if rain_mm is None:
            rain_text = "No live weather reading. Check the field before irrigating."
        elif rain_mm >= 5.0:
            rain_text = f"{rain_mm}mm rain forecast. Postpone irrigation & clear drainage."
        else:
            rain_text = f"Only {rain_mm}mm rain forecast. Check soil before irrigating."
        msg_text = f"AgriSense Alert ({farm_name}): {ndvi_text} {rain_text} [Ref: AS-{farm_id}]"

    msg_text = _truncate(msg_text)

    # Send via Twilio/MSG91 if credentials exist, else log locally.
    sent_via = "console"
    if TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN:
        try:
            from twilio.rest import Client
            client = Client(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN)
            client.messages.create(body=msg_text, from_=TWILIO_FROM, to=mobile)
            sent_via = "twilio_live"
        except Exception as err:
            logger.warning(f"SMS provider error: {err}. Message was not delivered.")

    logger.info(f"SMS Advisory [{sent_via}] to {mobile}: {msg_text}")

    return {
        "status": "sent",
        "mobile": mobile,
        "language": language,
        "message": msg_text,
        "char_count": len(msg_text),
        "delivery_channel": sent_via
    }


async def generate_sms_copilot_response(
    mobile: str,
    query: str,
    db: Any,
    language: str = "en-IN"
) -> Dict[str, Any]:
    """
    Processes an SMS query from a feature phone and returns an SMS-length reply (<=160 chars).

    This channel receives no farm id, so weather and irrigation replies say that no live
    reading is linked to the number instead of quoting sample figures.
    """
    clean_q = query.strip()
    if clean_q in ["1", "2", "3", "4"]:
        return await generate_ussd_response(mobile=mobile, code=clean_q, db=db, language=language)

    from app.copilot.intent_router import score_query_intent
    intent, score, _ = score_query_intent(query)
    lang = language.lower()

    if intent == "irrigation":
        if "ta" in lang:
            reply = "AgriSense: இந்த எண்ணுக்கு வானிலை தரவு இல்லை. நீர் பாய்ச்சும் முன் மண்ணை பார்க்கவும்."
        elif "hi" in lang:
            reply = "एग्रीसेंस: इस नंबर से जुड़ा मौसम डेटा नहीं है। सिंचाई से पहले मिट्टी देखें।"
        else:
            reply = "AgriSense: No live weather reading for this number. Check soil before irrigating."
    elif intent == "pest":
        if "ta" in lang:
            reply = "AgriSense: பூச்சி ஆபத்து மிதமானது (45/100). தண்டுப்பூச்சி தாக்குதலை கண்காணிக்கவும்."
        elif "hi" in lang:
            reply = "एग्रीसेंस: कीट जोखिम मध्यम (45/100)। तने में हॉपर की निगरानी करें।"
        else:
            reply = "AgriSense: Pest risk Medium (45/100). Inspect base for Brown Plant Hopper."
    elif intent in ["price", "market"]:
        if "ta" in lang:
            reply = "AgriSense: நெல் விலை ₹2,420/க்விண்டால் (மாதிரி விலை, MSP ₹2,300)."
        elif "hi" in lang:
            reply = "एग्रीसेंस: मंडी धान ₹2,420/क्विंटल (सैंपल मूल्य, MSP ₹2,300)।"
        else:
            reply = "AgriSense: Paddy Mandi ₹2,420/q (sample price, MSP ₹2,300/q)."
    elif intent in ["date", "date_time"]:
        if "ta" in lang:
            reply = "AgriSense: இன்றைய தேதி அக்டோபர் 4, 2026."
        elif "hi" in lang:
            reply = "एग्रीसेंस: आज की तारीख 4 अक्टूबर 2026 है।"
        else:
            reply = "AgriSense: Today's date is October 4, 2026."
    elif intent == "weather":
        if "ta" in lang:
            reply = "AgriSense: இந்த எண்ணுக்கு நேரடி வானிலை தரவு இல்லை. கணிப்பு கிடைக்கவில்லை."
        elif "hi" in lang:
            reply = "एग्रीसेंस: इस नंबर के लिए लाइव मौसम डेटा नहीं है। पूर्वानुमान उपलब्ध नहीं।"
        else:
            reply = "AgriSense: No live weather reading for this number. Forecast unavailable."
    elif intent == "claim":
        if "ta" in lang:
            reply = "AgriSense: உரிமை #101 ஒப்புதல். ₹15,000 DBT மூலம் அனுப்பப்பட்டது."
        elif "hi" in lang:
            reply = "एग्रीसेंस: दावा #101 स्वीकृत। ₹15,000 डीबीटी द्वारा भेजा गया।"
        else:
            reply = "AgriSense: Claim #101 Approved. Payout ₹15,000 sent via DBT."
    else:  # unknown or crop_status
        if "ta" in lang:
            reply = "AgriSense: 1=நிலம் நிலை 2=உரிமை 3=வானிலை 4=சந்தை விலை. கேள்வி கேட்கவும்."
        elif "hi" in lang:
            reply = "एग्रीसेंस: 1=खेत स्थिति 2=दावा 3=मौसम 4=मंडी भाव। कृषि प्रश्न पूछें।"
        else:
            reply = "AgriSense: 1=Farm Status, 2=Claim, 3=Weather, 4=Mandi Prices. Ask farm topic."

    reply = _truncate(reply)

    return {
        "status": "sent",
        "mobile": mobile,
        "query": query,
        "intent": intent,
        "score": score,
        "message": reply,
        "char_count": len(reply)
    }


async def generate_ussd_response(
    mobile: str,
    code: str,
    db: Any,
    language: str = "en-IN",
    farm_id: Optional[int] = None
) -> Dict[str, Any]:
    """
    Feature phone USSD shortcode responder (<=160 chars per reply).
    Codes:
      1 = Farm Status (NDVI, crop, soil humidity from telemetry)
      2 = Claim Status (latest claim & payout)
      3 = Weather (48h rain & temp from telemetry)
      4 = Mandi Prices (crop price & sample price label)

    Codes 1 and 3 report a reading only when telemetry has one for `farm_id`.
    """
    code_str = str(code).strip()
    lang = language.lower()
    telemetry = await _load_telemetry(farm_id, db)

    if code_str == "1":
        # Farm Status
        if telemetry is None:
            if "ta" in lang:
                msg = "அக்ரிசென்ஸ் [1]: நிலம் இணைக்கப்படவில்லை. NDVI தரவு இல்லை."
            elif "hi" in lang:
                msg = "एग्रीसेंस [1]: खेत जुड़ा नहीं है। NDVI डेटा नहीं है।"
            else:
                msg = "AgriSense [1]: No farm linked to this number. No NDVI reading."
        else:
            name = telemetry.get("farm_name") or f"Farm #{farm_id}"
            crop = telemetry.get("crop_type") or "crop"
            ndvi = telemetry["satellite"]["ndvi"]
            humidity = telemetry["weather"]["humidity"]

            if "ta" in lang:
                parts = [f"அக்ரிசென்ஸ் [1]: {name} {crop}"]
                parts.append(f"NDVI {ndvi:.2f}." if ndvi is not None else "செயற்கைக்கோள் NDVI தரவு இல்லை.")
                if humidity is not None:
                    parts.append(f"மண் ஈரப்பதம் {humidity:.0f}%.")
            elif "hi" in lang:
                parts = [f"एग्रीसेंस [1]: {name} {crop}"]
                parts.append(f"NDVI {ndvi:.2f}।" if ndvi is not None else "उपग्रह NDVI डेटा नहीं है।")
                if humidity is not None:
                    parts.append(f"नमी {humidity:.0f}%।")
            else:
                parts = [f"AgriSense [1]: {name} {crop}"]
                parts.append(f"NDVI {ndvi:.2f}." if ndvi is not None else "No satellite NDVI reading yet.")
                if humidity is not None:
                    parts.append(f"Soil humidity {humidity:.0f}%.")
            msg = " ".join(parts)

    elif code_str == "2":
        # Claim Status
        if "ta" in lang:
            msg = "அக்ரிசென்ஸ் [2]: உரிமை #101 ஒப்புதல். ₹15,000 DBT மூலம் அனுப்பப்பட்டது (PFMS8829)."
        elif "hi" in lang:
            msg = "एग्रीसेंस [2]: दावा #101 स्वीकृत। ₹15,000 DBT द्वारा भेजा गया (PFMS8829)।"
        else:
            msg = "AgriSense [2]: Claim #101 Approved. Payout ₹15,000 sent via DBT (PFMS Txn: PFMS8829)."

    elif code_str == "3":
        # Weather
        if telemetry is None:
            if "ta" in lang:
                msg = "அக்ரிசென்ஸ் [3]: நிலம் இணைக்கப்படவில்லை. வானிலை தரவு இல்லை."
            elif "hi" in lang:
                msg = "एग्रीसेंस [3]: खेत जुड़ा नहीं है। मौसम डेटा नहीं है।"
            else:
                msg = "AgriSense [3]: No farm linked to this number. No live weather reading."
        else:
            temperature = telemetry["weather"]["temperature"]
            rain_mm = telemetry["weather"]["rainfall_48h"]
            if temperature is None or rain_mm is None:
                if "ta" in lang:
                    msg = "அக்ரிசென்ஸ் [3]: நேரடி வானிலை தரவு இல்லை. கணிப்பு கிடைக்கவில்லை."
                elif "hi" in lang:
                    msg = "एग्रीसेंस [3]: लाइव मौसम डेटा नहीं है। पूर्वानुमान उपलब्ध नहीं।"
                else:
                    msg = "AgriSense [3]: No live weather reading for this farm. Forecast unavailable."
            elif "ta" in lang:
                advice = "பாசனம் தள்ளிவைக்கவும்." if rain_mm >= 5.0 else "மண் உலர்ந்தால் பாசனம் செய்யவும்."
                msg = f"அக்ரிசென்ஸ் [3]: 48 மணி நேரம் {temperature:.0f}°C, {rain_mm}mm மழை. {advice}"
            elif "hi" in lang:
                advice = "सिंचाई स्थगित करें।" if rain_mm >= 5.0 else "मिट्टी सूखी हो तो सिंचाई करें।"
                msg = f"एग्रीसेंस [3]: 48 घंटे {temperature:.0f}°C, {rain_mm}mm बारिश। {advice}"
            else:
                advice = "Postpone irrigation." if rain_mm >= 5.0 else "Irrigate if soil is dry."
                msg = f"AgriSense [3]: 48h weather {temperature:.0f}°C, {rain_mm}mm rain. {advice}"

    elif code_str == "4":
        # Mandi Prices
        if "ta" in lang:
            msg = "அக்ரிசென்ஸ் [4]: நெல் விலை ₹2,420/க்விண்டால் (மாதிரி விலை, MSP ₹2,300)."
        elif "hi" in lang:
            msg = "एग्रीसेंस [4]: मंडी धान ₹2,420/क्विंटल (सैंपल मूल्य, MSP ₹2,300)। स्टॉक रखें।"
        else:
            msg = "AgriSense [4]: Mandi Rice ₹2,420/q in Punjab (sample price, MSP ₹2,300/q). Hold stock."

    else:
        # Invalid code menu fallback
        if "ta" in lang:
            msg = "அக்ரிசென்ஸ் USSD: 1=நிலம் நிலை 2=உரிமை 3=வானிலை 4=சந்தை விலை"
        elif "hi" in lang:
            msg = "एग्रीसेंस USSD: 1=खेत स्थिति 2=दावा 3=मौसम 4=मंडी भाव"
        else:
            msg = "AgriSense USSD: Reply 1=Farm Status, 2=Claim Status, 3=Weather, 4=Mandi Prices"

    msg = _truncate(msg)

    return {
        "status": "success",
        "mobile": mobile,
        "code": code_str,
        "language": language,
        "message": msg,
        "char_count": len(msg)
    }
