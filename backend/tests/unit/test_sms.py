import pytest

from app.services import telemetry as telemetry_module
from app.services.sms_advisory import generate_sms_risk_advisory


def _telemetry(ndvi, rain, humidity=None):
    return {
        "farm_id": 1,
        "farm_name": "Patel Rice Farm #1",
        "crop_type": "Rice",
        "area_hectares": 2.0,
        "satellite": {
            "ndvi": ndvi,
            "vci": None,
            "acquisition_date": None,
            "source": "Sentinel-2 L2A" if ndvi is not None else None,
            "provenance": "archive" if ndvi is not None else "unavailable"
        },
        "weather": {
            "rainfall_48h": rain,
            "rain_forecast_7day_mm": rain,
            "temperature": 31.0 if rain is not None else None,
            "wind_speed": 10.0 if rain is not None else None,
            "humidity": humidity,
            "source": "Open-Meteo API",
            "status": "live" if rain is not None else "unavailable",
            "provenance": "live" if rain is not None else "unavailable"
        }
    }


@pytest.fixture
def stub_telemetry(monkeypatch):
    def _install(payload):
        async def fake_get_unified_farm_telemetry(farm_id, db):
            return payload

        monkeypatch.setattr(
            telemetry_module, "get_unified_farm_telemetry", fake_get_unified_farm_telemetry
        )

    return _install


@pytest.mark.asyncio
async def test_sms_advisory_uses_real_readings(stub_telemetry):
    """A farm with real readings gets those values, never a placeholder."""
    stub_telemetry(_telemetry(0.62, 4.2, 55.0))

    res = await generate_sms_risk_advisory(
        mobile="+919876543210", farm_id=1, db=object(), language="en-IN"
    )

    msg = res["message"]
    assert res["status"] == "sent"
    assert "NDVI=0.62" in msg
    assert "4.2mm" in msg
    assert "0.58" not in msg
    assert "12.5" not in msg
    assert len(msg) <= 160


@pytest.mark.asyncio
async def test_sms_advisory_reports_missing_readings_without_numbers(stub_telemetry):
    """No satellite image and no live weather must be stated, not estimated."""
    stub_telemetry(_telemetry(None, None, None))

    res = await generate_sms_risk_advisory(
        mobile="+919876543210", farm_id=1, db=object(), language="en-IN"
    )

    msg = res["message"]
    assert "No satellite NDVI reading" in msg
    assert "No live weather reading" in msg
    assert "0.58" not in msg
    assert "12.5" not in msg
    assert "38%" not in msg
    assert len(msg) <= 160


@pytest.mark.asyncio
@pytest.mark.parametrize("lang", ["en-IN", "hi-IN", "ta-IN"])
async def test_sms_advisory_character_length_limit(stub_telemetry, lang):
    """Generated advisories stay within the 160-character SMS segment limit."""
    stub_telemetry(_telemetry(0.62, 4.2, 55.0))

    res = await generate_sms_risk_advisory(
        mobile="+919876543210", farm_id=1, db=object(), language=lang
    )
    assert len(res["message"]) <= 160

    stub_telemetry(_telemetry(None, None, None))
    res_missing = await generate_sms_risk_advisory(
        mobile="+919876543210", farm_id=1, db=object(), language=lang
    )
    assert len(res_missing["message"]) <= 160


@pytest.mark.asyncio
async def test_sms_advisory_rejects_unknown_farm(stub_telemetry):
    """An unknown farm has no telemetry, so no advisory is produced for it."""
    stub_telemetry(None)

    with pytest.raises(ValueError):
        await generate_sms_risk_advisory(
            mobile="+919876543210", farm_id=424242, db=object(), language="en-IN"
        )
