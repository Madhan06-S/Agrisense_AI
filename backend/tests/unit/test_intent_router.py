"""
Unit tests for GSD Rule-Based Intent Router & Scoring Engine.
Verifies parametrized test cases, time-word isolation, priority tie-breaking,
and ensures topic questions containing 'today' / 'இன்று' / 'आज' never select date intent.
"""

import pytest
from app.copilot.intent_router import score_query_intent, detect_query_intent, normalize_query
from app.copilot.advisor import AgronomyAdvisor


@pytest.mark.parametrize(
    "query, expected_intent",
    [
        ("இன்று பாசனம் செய்ய வேண்டுமா?", "irrigation"),
        ("இன்று மழை வருமா?", "weather"),
        ("இன்று சந்தை விலை என்ன?", "price"),
        ("இன்று பூச்சி ஆபத்து உள்ளதா?", "pest"),
        ("இன்றைய தேதி என்ன?", "date"),
        ("இன்று என்ன தேதி?", "date"),
        ("आज सिंचाई करनी चाहिए?", "irrigation"),
        ("आज मंडी भाव क्या है?", "price"),
        ("आज की तारीख क्या है?", "date"),
        ("Should I irrigate today?", "irrigation"),
        ("What is today's date?", "date"),
        ("What is the price today?", "price"),
        ("Who won the cricket match yesterday?", "unknown"),
        ("random unrelated question", "unknown"),
    ]
)
def test_intent_router_parametrized_cases(query, expected_intent):
    intent, score, _ = score_query_intent(query)
    assert intent == expected_intent, f"Query '{query}' expected '{expected_intent}', got '{intent}' (score={score})"


TOPIC_TEST_CASES = [
    "இன்று பாசனம் செய்ய வேண்டுமா?",
    "இன்று மழை வருமா?",
    "இன்று சந்தை விலை என்ன?",
    "இன்று பூச்சி ஆபத்து உள்ளதா?",
    "आज सिंचाई करनी चाहिए?",
    "आज मंडी भाव क्या है?",
    "Should I irrigate today?",
    "What is the price today?",
]


def test_topic_questions_never_return_date_intent():
    """
    Critical Safety Rule: None of the topic questions containing time modifiers
    (e.g., 'இன்று', 'आज', 'today') should ever resolve to the 'date' intent.
    """
    for query in TOPIC_TEST_CASES:
        intent, score, _ = score_query_intent(query)
        assert intent != "date", f"Topic query '{query}' incorrectly matched date intent!"


@pytest.mark.parametrize("time_word", ["இன்று", "நாளை", "இப்போது", "आज", "कल", "अभी", "today", "tomorrow", "now"])
def test_time_words_alone_never_select_date_intent(time_word):
    """
    Time words alone must score 0 and return 'unknown', never 'date'.
    """
    intent, score, _ = score_query_intent(time_word)
    assert intent == "unknown"
    assert score == 0


def test_priority_tie_breaker():
    """
    Tests priority tie-breaker when multiple topic stems are matched:
    irrigation > pest > fertilizer > weather > price > claim > crop_status > date
    """
    # "irrigation" + "weather" tie (e.g. "irrigat rain") -> irrigation wins
    intent1, _, _ = score_query_intent("irrigat rain")
    assert intent1 == "irrigation"

    # "pest" + "weather" tie (e.g. "pest rain") -> pest wins
    intent2, _, _ = score_query_intent("pest rain")
    assert intent2 == "pest"

    # "fertilizer" + "price" tie -> fertilizer wins
    intent3, _, _ = score_query_intent("fertili price")
    assert intent3 == "fertilizer"


def test_advisor_integration_irrigation_vs_date():
    """
    Integration test: Verifies AgronomyAdvisor.generate_advisory returns irrigation advice
    for 'இன்று பாசனம் செய்ய வேண்டுமா?' and date response for 'இன்றைய தேதி என்ன?'.
    """
    advisor = AgronomyAdvisor()
    farm_profile = {"id": 105, "name": "Tamil Advisor Test", "crop_type": "Paddy"}
    weather = {"temp_c": 31.0, "precip_mm": 12.5}

    # 1. Tamil Irrigation Query with 'இன்று'
    res_irrigation = advisor.generate_advisory(
        farm_profile=farm_profile,
        latest_vector=[0.68] + [0.0] * 18,
        weather_forecast=weather,
        historical_damage=[],
        user_query="இன்று பாசனம் செய்ய வேண்டுமா?",
        language="ta-IN"
    )
    assert res_irrigation["intent"] == "irrigation"
    assert ("பாய்ச்ச" in res_irrigation["raw_text"] or "irrigate" in res_irrigation["raw_text"].lower() or "நீர்" in res_irrigation["raw_text"])
    assert "தேதி" not in res_irrigation["raw_text"]


    # 2. Tamil Date Query
    res_date = advisor.generate_advisory(
        farm_profile=farm_profile,
        latest_vector=[0.68] + [0.0] * 18,
        weather_forecast=weather,
        historical_damage=[],
        user_query="இன்றைய தேதி என்ன?",
        language="ta-IN"
    )
    assert res_date["intent"] == "date_time"
    assert any(d in res_date["raw_text"] for d in ["2026", "December", "2025", "November"])
    assert "தள்ளிவைக்கவும்" not in res_date["raw_text"]
