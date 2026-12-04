"""Regression tests for the Open-Meteo weather reading behind the IMD history.

They pin the two production hazards found in review: the forecast endpoint's
92-day ``past_days`` cap, and the tagged 503 a missing live reading must produce
instead of a 500.
"""

from datetime import date, timedelta
from types import SimpleNamespace

import pytest
from httpx import AsyncClient, ASGITransport

import app.integrations.imd as imd
from app.core.database import get_db
from app.main import app
from app.models.farm import Farm


class _Response:
    def __init__(self, payload):
        self._payload = payload

    def raise_for_status(self):
        pass

    def json(self):
        return self._payload


def _days_for(params):
    """The daily stamps a real Open-Meteo answer would carry for these params."""
    if "past_days" in params:
        return [
            (date.today() - timedelta(days=offset)).isoformat()
            for offset in range(params["past_days"] - 1, -1, -1)
        ]
    start = date.fromisoformat(params["start_date"])
    end = date.fromisoformat(params["end_date"])
    return [
        (start + timedelta(days=offset)).isoformat()
        for offset in range((end - start).days + 1)
    ]


@pytest.fixture
def live_mode(monkeypatch):
    """Run the production path against a recording stand-in for Open-Meteo."""
    calls = []

    def fake_get(url, params=None, timeout=None):
        params = params or {}
        calls.append({"url": url, "params": params})
        times = _days_for(params)
        daily = {variable: [1.0] * len(times) for variable in imd.DAILY_VARS.split(",")}
        daily["time"] = times
        return _Response({"daily": daily})

    monkeypatch.setattr(imd, "_demo_mode", lambda: False)
    monkeypatch.setattr(imd, "requests", SimpleNamespace(get=fake_get))
    return calls


@pytest.fixture
def no_weather(monkeypatch):
    """Run the production path against a source that answers with no records."""
    monkeypatch.setattr(imd, "_demo_mode", lambda: False)
    monkeypatch.setattr(
        imd, "requests", SimpleNamespace(get=lambda *args, **kwargs: _Response({"daily": {}}))
    )


@pytest.mark.parametrize(
    "days_back, endpoint, expected_past_days",
    [
        (2, "forecast", 3),
        (91, "forecast", imd.RECENT_WINDOW_DAYS),
        (92, "archive", None),
        (200, "archive", None),
    ],
)
def test_window_never_asks_for_more_past_days_than_the_api_allows(
    live_mode, days_back, endpoint, expected_past_days
):
    today = date.today()

    reading = imd.get_weather_history("Warangal", today - timedelta(days=days_back), today)

    call = live_mode[-1]
    assert endpoint in call["url"]
    assert call["params"].get("past_days") == expected_past_days
    assert reading["rainfall_mm"] > 0


def test_unavailable_reading_carries_a_tagged_503_payload():
    detail = imd.IMDUnavailable("rainfall", "Warangal", "source returned no daily records").as_detail()

    assert imd.IMDUnavailable.status_code == 503
    assert detail["tag"] == "IMD_DATA_UNAVAILABLE"
    assert detail["status"] == "unavailable"
    assert detail["provenance"] == "unavailable"
    assert detail["parameter"] == "rainfall"
    assert detail["district"] == "Warangal"


@pytest.mark.asyncio
async def test_risk_endpoint_answers_tagged_503_without_live_weather(db_session, no_weather):
    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as ac:
            response = await ac.get("/api/v1/insurance/risk/1")
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 503
    detail = response.json()["detail"]
    assert detail["tag"] == "IMD_DATA_UNAVAILABLE"
    assert detail["parameter"] == "weather_history"
    assert detail["status"] == "unavailable"


@pytest.mark.asyncio
async def test_parametric_endpoint_answers_tagged_503_without_live_weather(db_session, no_weather):
    db_session.add(Farm(farmer_id=1, name="IMD weather test farm", crop_type="Rice", district="Pune"))
    await db_session.commit()

    async def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as ac:
            response = await ac.post(
                "/api/v1/insurance/parametric/evaluate",
                json={"farm_id": 1, "parameter": "rainfall"},
            )
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 503
    detail = response.json()["detail"]
    assert detail["tag"] == "IMD_DATA_UNAVAILABLE"
    assert detail["parameter"] == "rainfall"
