import pytest
import httpx
from httpx import AsyncClient
from app.main import app
from app.core.database import get_db
from app.models.farm import Farm
from app.core.security import get_current_user
from app.models.user import User


@pytest.mark.asyncio
async def test_telemetry_and_copilot_report_missing_readings(db_session):
    """
    A farm without processed satellite imagery or a boundary must expose null readings,
    and the copilot card must say the reading is unavailable instead of inventing one.
    """

    async def override_get_db():
        yield db_session

    mock_user = User(id=1, phone="9876543210", role="farmer", full_name="Test Farmer")

    async def override_get_current_user():
        return mock_user

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_current_user] = override_get_current_user

    # Seed a farm with no satellite image and no boundary.
    farm = Farm(
        id=1,
        farmer_id=1,
        name="Test Telemetry Farm",
        crop_type="Rice",
        area_hectares=2.5
    )
    db_session.add(farm)
    await db_session.commit()

    transport = httpx.ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as ac:
        # 1. Unified telemetry must not invent an NDVI, VCI or weather reading.
        telemetry_res = await ac.get(f"/api/v1/farms/{farm.id}/telemetry")
        assert telemetry_res.status_code == 200
        telemetry_data = telemetry_res.json()

        satellite = telemetry_data["satellite"]
        weather = telemetry_data["weather"]

        assert satellite["ndvi"] is None
        assert satellite["vci"] is None
        assert satellite["acquisition_date"] is None
        assert satellite["source"] is None
        assert satellite["provenance"] == "unavailable"

        assert weather["rainfall_48h"] is None
        assert weather["humidity"] is None
        assert weather["temperature"] is None
        assert weather["status"] == "unavailable"

        # 2. The copilot card must report the missing readings and give no irrigation order.
        copilot_res = await ac.post(
            "/api/v1/copilot/advise",
            json={"farm_id": farm.id, "prompt": "Check crop status"}
        )
        assert copilot_res.status_code == 200
        copilot_data = copilot_res.json()

        context_summary = copilot_data.get("context_summary", "")
        assert "NDVI: not available" in context_summary
        assert "Soil Moisture: not available" in context_summary
        assert "Rain Forecast: not available" in context_summary
        assert "0.58" not in context_summary
        assert "12.5" not in context_summary

        farm_advice = copilot_data["farm_advice"]
        assert farm_advice["ndvi"] is None
        assert farm_advice["soil_moisture"] is None
        assert farm_advice["rain_48h"] is None
        assert farm_advice["irrigation"] == "unknown"
        assert copilot_data["health_status"]["status"] == "unknown"

        # 3. Unknown farms have no telemetry payload at all.
        missing_res = await ac.get("/api/v1/farms/99999/telemetry")
        assert missing_res.status_code == 404

        # 4. Copilot insights must not estimate the metrics they cannot compute.
        insights_res = await ac.get(f"/api/v1/copilot/insights/{farm.id}")
        assert insights_res.status_code == 200
        insights = insights_res.json()
        assert insights["ndvi"] is None
        assert insights["soil_humidity_pct"] is None
        assert insights["insights"]["yield"] is None
        assert insights["insights"]["pest_risk"] is None
        assert insights["insights"]["irrigation"] is None
        assert insights["insights"]["market"] is not None

        unknown_insights = await ac.get("/api/v1/copilot/insights/99999")
        assert unknown_insights.status_code == 404

    app.dependency_overrides.clear()


def test_centroid_parses_wkt_boundary():
    """A boundary stored as WKT by create_farm must still yield a real centroid."""
    from app.decision.engine import _get_farm_centroid

    farm = Farm(
        id=2,
        farmer_id=1,
        name="WKT Farm",
        crop_type="Rice",
        boundary=(
            "POLYGON ((73.9195 18.8515, 73.9215 18.8515, 73.9215 18.8533, "
            "73.9195 18.8533, 73.9195 18.8515))"
        )
    )

    lat, lon = _get_farm_centroid(farm, allow_default=False)

    assert lat is not None and lon is not None
    assert round(lat, 3) == 18.852
    assert round(lon, 3) == 73.921


def test_centroid_without_boundary_never_uses_default_coordinates():
    from app.decision.engine import _get_farm_centroid

    farm = Farm(id=3, farmer_id=1, name="No Boundary", crop_type="Rice")

    assert _get_farm_centroid(farm, allow_default=False) == (None, None)


@pytest.mark.asyncio
async def test_claim_ndvi_is_unavailable_without_a_reading(db_session, monkeypatch):
    """Claim NDVI must be null, never a typical-farm guess, when no scene exists."""
    from app.integrations import gee_service

    farm = Farm(id=4, farmer_id=1, name="No Reading Farm", crop_type="Wheat", area_hectares=1.5)
    db_session.add(farm)
    await db_session.commit()

    def _must_not_fetch(*args, **kwargs):
        raise AssertionError("NDVI archive must not be queried without a farm boundary")

    monkeypatch.setattr(gee_service, "fetch_ndvi_for_geometry", _must_not_fetch)

    data = await gee_service.get_farm_ndvi_data(4, db_session)

    assert data["ndvi_mean"] is None
    assert data["ndvi_score"] is None
    assert data["status"] == "unavailable"
    assert data["provenance"] == "unavailable"


def test_boundary_to_geojson_parses_stored_wkt():
    """The WKT boundary stored by farm registration must be readable for NDVI reads."""
    from app.services.sentinel_ndvi import boundary_to_geojson

    geometry = boundary_to_geojson(
        "POLYGON ((73.9195 18.8515, 73.9215 18.8515, 73.9215 18.8533, "
        "73.9195 18.8533, 73.9195 18.8515))"
    )

    assert geometry is not None
    assert geometry["type"] == "Polygon"
    assert boundary_to_geojson(None) is None
