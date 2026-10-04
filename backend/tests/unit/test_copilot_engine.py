import pytest
from app.copilot.ml_models import (
    normalize_moisture_humidity,
    estimate_yield,
    forecast_pest_risk,
    schedule_irrigation,
    get_market_advisory,
    diagnose_leaf_disease
)
from app.copilot.advisor import AgronomyAdvisor

def test_moisture_normalization_bug_0_fix():
    # Decimal fraction case: 0.35 -> 35.0%
    assert normalize_moisture_humidity(0.35) == 35.0

    # Normal percentage case: 38.5 -> 38.5%
    assert normalize_moisture_humidity(38.5) == 38.5

    # Out of bounds high: 3500% -> 100.0%
    assert normalize_moisture_humidity(3500.0) == 100.0

    # Out of bounds negative: -10.0% -> 0.0%
    assert normalize_moisture_humidity(-10.0) == 0.0

    # Invalid input string -> default 45.0%
    assert normalize_moisture_humidity("invalid") == 45.0


def test_pest_risk_forecast_matrix():
    # High humidity + optimal temp + high rain -> HIGH risk
    high_risk = forecast_pest_risk("Rice", relative_humidity=80.0, temp_c=30.0, rain_mm=20.0)
    assert high_risk["risk_level"] == "HIGH"
    assert high_risk["pest_risk_score"] >= 70
    assert "Brown Plant Hopper (BPH)" in high_risk["top_likely_pests"]

    # Low humidity + low rain -> LOW risk
    low_risk = forecast_pest_risk("Rice", relative_humidity=40.0, temp_c=20.0, rain_mm=0.0)
    assert low_risk["risk_level"] == "LOW"


def test_irrigation_scheduler():
    # Rain forecast (30mm) >= Deficit -> POSTPONE_IRRIGATION / SKIP_IRRIGATION
    skip_res = schedule_irrigation("Rice", soil_moisture_pct=60.0, rain_forecast_7day_mm=30.0)
    assert skip_res["action"] in ["POSTPONE_IRRIGATION", "SKIP_IRRIGATION"]
    assert skip_res["recommended_volume_l_per_ha"] == 0

    # Dry soil + zero rain -> IRRIGATE_TODAY
    irrig_res = schedule_irrigation("Rice", soil_moisture_pct=25.0, rain_forecast_7day_mm=2.0)
    assert irrig_res["action"] == "IRRIGATE_TODAY"
    assert irrig_res["recommended_volume_l_per_ha"] > 0


def test_yield_estimate_sanity():
    res = estimate_yield(ndvi_history=[0.75, 0.78, 0.80], crop_type="Rice", area_hectares=2.0)
    assert res["estimated_yield_per_acre"] > 0
    assert res["area_acres"] == pytest.approx(4.94, abs=0.1)
    assert res["status"] in ["ABOVE_AVERAGE", "ON_PAR", "BELOW_AVERAGE"]


def test_market_advisory():
    from app.copilot.ml_models import fetch_mandi_prices, MANDI_PRICE_CACHE

    # 1. Fetch prices schema & caching test
    data1 = fetch_mandi_prices("Wheat", "Punjab")
    assert "modal_price" in data1
    assert "market" in data1
    assert "source" in data1
    assert data1["source"] in ["AGMARKNET_LIVE", "STATIC_FALLBACK"]

    # 2. Verify cache hit
    cache_key = "wheat_punjab"
    assert cache_key in MANDI_PRICE_CACHE
    data2 = fetch_mandi_prices("Wheat", "Punjab")
    assert data2 == data1

    # 3. Advisory calculation & stamp verification
    adv = get_market_advisory("Wheat", "Punjab")
    assert adv["msp_inr"] == 2425
    assert adv["recommendation"] in ["SELL_NOW", "HOLD_FOR_TARGET", "SELL_TO_GOVT_PROCUREMENT"]
    assert "percentage_above_msp" in adv
    if adv["source"] == "STATIC_FALLBACK":
        assert adv["fallback_stamp"] is not None
        assert "prices as of" in adv["fallback_stamp"]
        assert "live feed unavailable" in adv["fallback_stamp"]



def test_leaf_diagnose_fallback():
    diag = diagnose_leaf_disease(image_base64="", crop_type="Rice", openrouter_api_key="")
    assert "disease_name" in diag
    assert diag["confidence"] > 0.5
    assert "treatment_english" in diag


def test_et0_penman_monteith_sanity_bounds():
    from app.copilot.ml_models import et0_penman_monteith

    # Typical Indian conditions: 25°C, 60% RH, 1.5 m/s wind, 14.0 MJ/m2/day solar rad
    weather = {
        "temp_c": 25.0,
        "humidity_pct": 60.0,
        "wind_speed_m_s": 1.5,
        "solar_rad_mj_m2": 14.0
    }
    et0 = et0_penman_monteith(weather)
    # FAO-56 worked example target range for typical conditions: 3.5 - 4.5 mm/day
    assert 3.5 <= et0 <= 4.5, f"ET0 {et0} mm/day outside FAO-56 expected range 3.5-4.5"



def test_crop_kc_lookup():
    from app.copilot.ml_models import get_crop_kc
    assert get_crop_kc("Rice", "vegetative") == 1.20
    assert get_crop_kc("wheat", "flowering") == 1.15
    assert get_crop_kc("Cotton", "maturity") == 0.70
    assert get_crop_kc("unknown_crop", "vegetative") == 1.0


def test_irrigation_decision_boundary():
    from app.copilot.ml_models import schedule_irrigation

    # Field capacity = 60mm.
    # Deficit = 25.0mm -> moisture = 35mm -> moisture_pct = (35/60)*100 = 58.333%
    # Deficit <= 25mm -> WAIT_WITH_ESTIMATE
    res_wait = schedule_irrigation("Rice", soil_moisture_pct=58.333, rain_forecast_7day_mm=0.0)
    assert res_wait["deficit_mm"] == 25.0
    assert res_wait["action"] == "WAIT_WITH_ESTIMATE"

    # Deficit = 25.1mm -> moisture = 34.9mm -> moisture_pct = (34.9/60)*100 = 58.167%
    # Deficit > 25mm -> IRRIGATE_TODAY
    res_irrigate = schedule_irrigation("Rice", soil_moisture_pct=58.167, rain_forecast_7day_mm=0.0)
    assert res_irrigate["deficit_mm"] == 25.1
    assert res_irrigate["action"] == "IRRIGATE_TODAY"


def test_single_advice_object_consistency():
    """
    Verifies that all copilot response fields (action_first, farm_advice, advisories)
    agree on 'postpone' when rain forecast is >= 10.0mm, regardless of soil moisture.
    """
    advisor = AgronomyAdvisor()
    farm_profile = {"id": 101, "name": "Single Advice Farm", "crop_type": "Paddy", "area_hectares": 2.5}
    weather = {"temp_c": 31.0, "precip_mm": 12.5, "precip_probability": 0.8}

    res = advisor.generate_advisory(
        farm_profile=farm_profile,
        latest_vector=[0.68] + [0.0] * 18,
        weather_forecast=weather,
        historical_damage=[],
        user_query="Should I irrigate?",
        language="ta-IN"
    )

    # 1. Single advice object check
    advice_obj = res["farm_advice"]
    assert advice_obj["irrigation"] == "postpone"
    assert advice_obj["soil_moisture"] == 38.0
    assert advice_obj["rain_forecast"] == 12.5

    # 2. Priority action check (Tamil)
    action_first = res["action_first"]
    assert "தள்ளிவைக்கவும்" in action_first["action_tamil"] or "Postpone" in action_first["action_english"]

    # 3. Intent check
    assert res["intent"] == "irrigation"


def test_tamil_date_query_intent():
    """
    Verifies that asking "what's today's date?" in Tamil ('இன்றைய தேதி என்ன?')
    returns today's date in Tamil and DOES NOT return irrigation advice.
    """
    advisor = AgronomyAdvisor()
    farm_profile = {"id": 102, "name": "Date Test Farm", "crop_type": "Paddy"}

    res = advisor.generate_advisory(
        farm_profile=farm_profile,
        latest_vector=[0.68] + [0.0] * 18,
        weather_forecast={"temp_c": 30.0, "precip_mm": 12.5},
        historical_damage=[],
        user_query="இன்றைய தேதி என்ன?",
        language="ta-IN"
    )

    assert res["intent"] == "date_time"
    assert any(d in res["raw_text"] for d in ["அக்டோபர் 4", "October 4", "2026"])
    assert "நீர் பாய்ச்சுவது" not in res["raw_text"]


def test_unknown_intent_guidance():
    """
    Verifies that unknown/non-agronomy queries return guidance to choose quick ask options.
    """
    advisor = AgronomyAdvisor()
    farm_profile = {"id": 103, "name": "Unknown Query Farm", "crop_type": "Paddy"}

    res = advisor.generate_advisory(
        farm_profile=farm_profile,
        latest_vector=[0.68] + [0.0] * 18,
        weather_forecast={"temp_c": 30.0, "precip_mm": 12.5},
        historical_damage=[],
        user_query="Who won the cricket match yesterday?",
        language="en-IN"
    )

    assert res["intent"] == "unknown"
    assert any(term in res["raw_text"].lower() for term in ["farm", "quick ask", "agricultural", "topics"])



